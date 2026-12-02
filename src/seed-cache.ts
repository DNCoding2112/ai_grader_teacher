import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadAnswers } from "./data";

// Loads already-successful grades from earlier `npm run compare` result files into the
// resume cache, so they are not re-graded (saves free-tier quota). Failed rows are skipped.
//   npm run seed-cache
const CACHE = "results/cache.json";
const lengths = new Map<string, number>();
for (const a of [...loadAnswers(), ...loadAnswers("eval/holdout.jsonl")]) lengths.set(a.id, a.answer.length);

const cache: Record<string, unknown> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
let added = 0;
for (const f of readdirSync("results").filter((x) => /^compare-.*\.json$/.test(x))) {
  const run = JSON.parse(readFileSync(`results/${f}`, "utf8"));
  for (const [kind, side] of [["base", run.baseline], ["new", run.current]] as const) {
    for (const r of side?.rows ?? []) {
      if (r.ai === null || !lengths.has(r.id)) continue;
      const key = `${kind}|${run.model}|v${kind === "new" ? run.votes : 1}|${r.id}|${lengths.get(r.id)}`;
      if (!cache[key]) { cache[key] = r; added++; }
    }
  }
}
mkdirSync("results", { recursive: true });
writeFileSync(CACHE, JSON.stringify(cache));
console.log(`Seeded ${added} grades into ${CACHE}.`);
