import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadAnswers, loadQuestions, type StudentAnswer } from "./data";
import { baselineGradeDetailed } from "./baseline-grader";
import { gradeAnswerDetailed } from "./grader";
import { bootstrapCI, computeMetrics, confusionMatrix, cost, PRICES, selective, type Pair } from "./metrics";

// Runs the ORIGINAL grader and the CURRENT grader over the same answers with the same
// metrics code, so before/after is apples to apples.
//
//   npm run compare                      # 60 labelled answers (dev set)
//   npm run compare -- --set holdout     # my 30 extra answers (eval/holdout.jsonl)
//   npm run compare -- --set all --votes 3
//   npm run compare -- --only new        # skip the baseline (saves quota)

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const set = arg("set", "dev");
const votes = Number(arg("votes", "1"));
const only = arg("only", "both");
const concurrency = Number(arg("concurrency", "2"));
const delayMs = Number(arg("delay", "0")); // pause after each call, to stay under a requests-per-minute limit
const modelSpec = process.env.MODEL ?? "google:gemini-2.5-flash-lite";
const modelId = modelSpec.split(":").slice(1).join(":");
const price = PRICES[modelId];

const questions = loadQuestions();
const answers: StudentAnswer[] =
  set === "holdout" ? loadAnswers("eval/holdout.jsonl") : set === "all" ? [...loadAnswers(), ...loadAnswers("eval/holdout.jsonl")] : loadAnswers();

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        process.stdout.write(".");
      }
    }),
  );
  process.stdout.write("\n");
  return out;
}


// Resume cache: successful grades are saved, so a re-run after a quota error only repeats the failures.
const CACHE = "results/cache.json";
const cache: Record<string, Row> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
function cachedPool(kind: "base" | "new", fn: (a: StudentAnswer) => Promise<Row>): Promise<Row[]> {
  return pool(answers, concurrency, async (a) => {
    const key = `${kind}|${modelSpec}|v${kind === "new" ? votes : 1}|${a.id}|${a.answer.length}`;
    if (cache[key]) return cache[key];
    const row = await fn(a);
    if (row.ai !== null) {
      cache[key] = row;
      mkdirSync("results", { recursive: true });
      writeFileSync(CACHE, JSON.stringify(cache));
    }
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return row;
  });
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pctr = (ci: [number, number] | null) => (ci ? `[${pct(ci[0])}, ${pct(ci[1])}]` : "n/a");
const pctile = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
};

type Row = {
  id: string;
  questionId: string;
  professor: number;
  ai: number | null;
  needsReview: boolean;
  reviewReasons: string[];
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  calls: number;
  note: string;
};

async function runBaseline(): Promise<Row[]> {
  console.log(`Baseline grader on ${answers.length} answers (${set})`);
  return cachedPool("base", async (a) => {
    const q = questions.find((x) => x.id === a.questionId)!;
    try {
      const r = await baselineGradeDetailed(q, a.answer);
      return { id: a.id, questionId: a.questionId, professor: a.professorScore, ai: r.score, needsReview: false, reviewReasons: [], latencyMs: r.latencyMs, inputTokens: r.inputTokens, outputTokens: r.outputTokens, calls: 1, note: r.raw.slice(0, 300) };
    } catch (e) {
      return { id: a.id, questionId: a.questionId, professor: a.professorScore, ai: null, needsReview: true, reviewReasons: ["error"], latencyMs: 0, inputTokens: 0, outputTokens: 0, calls: 1, note: String(e) };
    }
  });
}

async function runNew(): Promise<Row[]> {
  console.log(`Current grader on ${answers.length} answers (${set}), votes=${votes}`);
  return cachedPool("new", async (a) => {
    const q = questions.find((x) => x.id === a.questionId)!;
    const { details, telemetry } = await gradeAnswerDetailed(q, a.answer, { votes });
    return { id: a.id, questionId: a.questionId, professor: a.professorScore, ai: details.score, needsReview: details.needsReview, reviewReasons: details.reviewReasons, latencyMs: telemetry.latencyMs, inputTokens: telemetry.inputTokens, outputTokens: telemetry.outputTokens, calls: telemetry.calls, note: details.score === null ? details.reviewReasons.join('; ') : details.reasoning };
  });
}

function report(name: string, rows: Row[]) {
  const pairs: Pair[] = rows.map((r) => ({ professor: r.professor, ai: r.ai }));
  const m = computeMetrics(pairs);
  const tin = rows.reduce((a, r) => a + r.inputTokens, 0);
  const tout = rows.reduce((a, r) => a + r.outputTokens, 0);
  const lat = rows.map((r) => r.latencyMs).filter((x) => x > 0);
  console.log(`\n=== ${name} (n=${m.n}, no score: ${m.unscored}) ===`);
  console.log(`exact agreement : ${pct(m.exact)}  95% CI ${pctr(bootstrapCI(pairs, (x) => x.exact))}`);
  console.log(`within 1 point  : ${pct(m.within1)}  95% CI ${pctr(bootstrapCI(pairs, (x) => x.within1))}`);
  console.log(`severe (>=2 off): ${pct(m.severe)}`);
  console.log(`over / under    : ${pct(m.overGrade)} / ${pct(m.underGrade)}   mean signed error ${m.meanSignedError.toFixed(2)} (+ = lenient)`);
  console.log(`QWK             : ${m.qwk === null ? "n/a" : m.qwk.toFixed(3)}   MAE ${m.mae.toFixed(2)}   pass/fail(>=3) agree ${pct(m.passFailAgree)}`);
  for (const q of ["q1", "q2", "q3"]) {
    const sub = computeMetrics(pairs.filter((_, i) => rows[i].questionId === q));
    console.log(`  ${q}: exact ${pct(sub.exact)}  within1 ${pct(sub.within1)}  (n=${sub.n})`);
  }
  console.log("confusion (rows=professor 0-4, cols=AI 0-4):");
  for (const [i, r] of confusionMatrix(pairs).entries()) console.log(`  ${i}: ${r.join(" ")}`);
  const usd = price ? cost(tin, tout, price) : null;
  console.log(
    `tokens in/out   : ${tin}/${tout}  calls: ${rows.reduce((a, r) => a + r.calls, 0)}` +
      (usd !== null ? `  cost: $${usd.toFixed(5)} total, $${(usd / rows.length).toFixed(6)} per grade (${modelId} paid tier)` : `  (no price known for ${modelId})`),
  );
  console.log(`latency per grade: p50 ${Math.round(pctile(lat, 0.5))} ms, p95 ${Math.round(pctile(lat, 0.95))} ms (concurrency ${concurrency}; wall-clock per call, includes retries)`);
  return m;
}


// Fail fast with the real error instead of 60 silent nulls (wrong MODEL id, bad key, no quota...).
async function preflight() {
  const q = questions[0];
  const { details } = await gradeAnswerDetailed(q, "The hash function turns the key into an index so lookup jumps straight to the slot.");
  if (details.score === null) {
    console.error(`\nPreflight failed. The model call did not work, so a full run would be meaningless.\nModel: ${modelSpec}\nReason: ${details.reviewReasons.join("; ")}\n\nCheck MODEL in .env (try google:gemini-2.5-flash-lite), your API key, and your quota.`);
    process.exit(1);
  }
  console.log(`Preflight OK (${modelSpec}).`);
}

function errorSummary(name: string, rows: Row[]) {
  const failed = rows.filter((r) => r.ai === null && r.note);
  if (failed.length === 0) return;
  const counts = new Map<string, number>();
  for (const r of failed) {
    const k = r.note.replace(/\s+/g, " ").slice(0, 200);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  console.log(`\n${name}: ${failed.length}/${rows.length} calls produced no score. Reasons:`);
  for (const [k, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)) console.log(`  ${n}x ${k}`);
}

await preflight();

const out: Record<string, unknown> = { set, votes, model: modelSpec, at: new Date().toISOString() };

if (only !== "new") {
  const rows = await runBaseline();
  out.baseline = { metrics: report("BASELINE", rows), rows };
  errorSummary("BASELINE", rows);
}
if (only !== "baseline") {
  const rows = await runNew();
  out.current = { metrics: report(`CURRENT (votes=${votes})`, rows), rows };
  errorSummary("CURRENT", rows);
  const flagged = rows.filter((r) => r.needsReview).length;
  const sel = selective(rows);
  console.log(`\nReview routing: ${flagged}/${rows.length} flagged for the professor.`);
  console.log(`Auto-graded share (coverage): ${pct(sel.coverage)}; on those: exact ${pct(sel.exact)}, within1 ${pct(sel.within1)}, severe ${pct(sel.severe)}`);
  const misses = rows.filter((r) => r.ai === null || Math.abs((r.ai as number) - r.professor) >= 1);
  console.log(`\nDisagreements (${misses.length}):`);
  for (const r of misses) console.log(`  ${r.id} ${r.questionId} prof=${r.professor} ai=${r.ai}${r.needsReview ? " [review]" : ""} | ${r.note.replace(/\s+/g, " ").slice(0, 140)}`);
}

mkdirSync("results", { recursive: true });
const file = `results/compare-${set}-${only}-v${votes}.json`;
writeFileSync(file, JSON.stringify(out, null, 2));
console.log(`\nSaved ${file}`);