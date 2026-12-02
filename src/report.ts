import { existsSync, readFileSync } from "node:fs";
import { bootstrapCI, computeMetrics, cost, PRICES, selective, type Metrics } from "./metrics";

// Prints markdown tables from the files written by `npm run compare`, so the numbers in
// REPORT.md are copied from a run, not typed by hand.
//   npm run report
//   npm run report -- results/compare-dev-both-v1.json results/compare-holdout-both-v1.json

type Row = { id: string; questionId: string; professor: number; ai: number | null; needsReview: boolean; latencyMs: number; inputTokens: number; outputTokens: number; calls: number };
type Side = { metrics: Metrics; rows: Row[] };
type Run = { set: string; votes: number; model: string; baseline?: Side; current?: Side };

const files = process.argv.slice(2);
if (files.length === 0) for (const f of ["results/compare-dev-both-v1.json", "results/compare-holdout-both-v1.json"]) if (existsSync(f)) files.push(f);
if (files.length === 0) {
  console.log("No results found. Run: npm run compare  (and: npm run compare -- --set holdout)");
  process.exit(1);
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const pair = (rows: Row[]) => rows.map((r) => ({ professor: r.professor, ai: r.ai }));
const ci = (rows: Row[], f: (m: Metrics) => number | null) => {
  const c = bootstrapCI(pair(rows), f);
  return c ? `${pct(c[0])}-${pct(c[1])}` : "n/a";
};
const p = (xs: number[], q: number) => {
  const s = xs.filter((x) => x > 0).sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))]) : 0;
};

for (const f of files) {
  const run = JSON.parse(readFileSync(f, "utf8")) as Run;
  const id = run.model.split(":").slice(1).join(":");
  const price = PRICES[id];
  console.log(`\n### ${run.set} set, model ${run.model}, votes=${run.votes}  (${f})\n`);
  console.log("| | exact | within 1 | severe (2+ off) | over-graded | QWK | cost / grade | latency p50 / p95 |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const [name, side] of [["original", run.baseline], ["new", run.current]] as const) {
    if (!side) continue;
    const m = computeMetrics(pair(side.rows));
    const tin = side.rows.reduce((a, r) => a + r.inputTokens, 0);
    const tout = side.rows.reduce((a, r) => a + r.outputTokens, 0);
    const usd = price ? `$${(cost(tin, tout, price) / side.rows.length).toFixed(5)}` : "n/a";
    const lat = side.rows.map((r) => r.latencyMs);
    console.log(
      `| ${name} | ${pct(m.exact)} (${ci(side.rows, (x) => x.exact)}) | ${pct(m.within1)} (${ci(side.rows, (x) => x.within1)}) | ${pct(m.severe)} | ${pct(m.overGrade)} | ${m.qwk === null ? "n/a" : m.qwk.toFixed(2)} | ${usd} | ${p(lat, 0.5)} / ${p(lat, 0.95)} ms |`,
    );
  }
  if (run.current) {
    const s = selective(run.current.rows);
    const flagged = run.current.rows.filter((r) => r.needsReview).length;
    console.log(`\nReview flag: ${flagged}/${run.current.rows.length} sent to the professor. Auto-graded ${pct(s.coverage)} of answers; on those, exact ${pct(s.exact)}, within-1 ${pct(s.within1)}, severe ${pct(s.severe)}.`);
  }
}
