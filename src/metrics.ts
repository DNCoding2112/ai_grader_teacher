// Agreement metrics between the professor's score and the AI's score (both 0-4).
//
// What "agree" should mean: a single exact-match number hides too much. Scores are
// ordinal, a 3-vs-4 miss is not the same as a 0-vs-4 miss, and the professor's own
// labels are noisy at the boundaries. So we report several, and rank them:
//   - exact agreement      : strict, what a student sees as "same grade"
//   - within-1 agreement   : "would a professor shrug?" (headline for usability)
//   - severe errors (|d|>=2): the ones that cause complaints, the real risk
//   - over-grade rate (AI>prof): the more costly direction (credit not earned)
//   - QWK                  : chance-corrected, penalises big misses more than small
//   - pass/fail at >=3     : the coarse decision many courses really care about

export type Pair = { professor: number; ai: number | null };

export type Metrics = {
  n: number;
  scored: number; // pairs where the AI produced a score
  unscored: number; // AI returned null (counted as disagreement in agreement metrics)
  exact: number;
  within1: number;
  severe: number; // share with |diff| >= 2
  overGrade: number; // share with ai > professor
  underGrade: number; // share with ai < professor
  meanSignedError: number; // ai - professor; positive = lenient
  mae: number;
  qwk: number | null;
  passFailAgree: number; // agreement on (score >= 3)
};

const LEVELS = 5;

export function confusionMatrix(pairs: Pair[]): number[][] {
  const m = Array.from({ length: LEVELS }, () => Array(LEVELS).fill(0));
  for (const p of pairs) if (p.ai !== null) m[p.professor][p.ai]++;
  return m; // rows = professor, columns = AI
}

export function quadraticWeightedKappa(pairs: Pair[]): number | null {
  const scored = pairs.filter((p): p is { professor: number; ai: number } => p.ai !== null);
  const n = scored.length;
  if (n === 0) return null;
  const observed = confusionMatrix(scored);
  const rowTotals = Array(LEVELS).fill(0);
  const colTotals = Array(LEVELS).fill(0);
  for (let i = 0; i < LEVELS; i++)
    for (let j = 0; j < LEVELS; j++) {
      rowTotals[i] += observed[i][j];
      colTotals[j] += observed[i][j];
    }
  let num = 0;
  let den = 0;
  for (let i = 0; i < LEVELS; i++)
    for (let j = 0; j < LEVELS; j++) {
      const w = ((i - j) * (i - j)) / ((LEVELS - 1) * (LEVELS - 1));
      const expected = (rowTotals[i] * colTotals[j]) / n;
      num += w * observed[i][j];
      den += w * expected;
    }
  // den === 0 only when both raters are constant at the same level: kappa is undefined.
  // (If just the AI is constant, kappa is 0: no better than chance.)
  return den === 0 ? null : 1 - num / den;
}

export function computeMetrics(pairs: Pair[]): Metrics {
  const n = pairs.length;
  const scored = pairs.filter((p): p is { professor: number; ai: number } => p.ai !== null);
  const diffs = scored.map((p) => p.ai - p.professor);
  const count = (f: (d: number) => boolean) => diffs.filter(f).length;
  const share = (k: number) => (n === 0 ? 0 : k / n);

  return {
    n,
    scored: scored.length,
    unscored: n - scored.length,
    exact: share(count((d) => d === 0)),
    within1: share(count((d) => Math.abs(d) <= 1)),
    severe: share(count((d) => Math.abs(d) >= 2) + (n - scored.length)),
    overGrade: share(count((d) => d > 0)),
    underGrade: share(count((d) => d < 0)),
    meanSignedError: scored.length ? diffs.reduce((a, b) => a + b, 0) / scored.length : 0,
    mae: scored.length ? diffs.reduce((a, b) => a + Math.abs(b), 0) / scored.length : 0,
    qwk: quadraticWeightedKappa(pairs),
    passFailAgree: share(scored.filter((p) => p.ai >= 3 === p.professor >= 3).length),
  };
}

// Bootstrap confidence interval. With n=60 a single number is misleading: one answer is 1.7%.
export function bootstrapCI(
  pairs: Pair[],
  stat: (m: Metrics) => number | null,
  iterations = 2000,
  seed = 1,
): [number, number] | null {
  let s = seed;
  const rand = () => {
    // mulberry32: small deterministic PRNG so reports are reproducible
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const values: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const sample = Array.from({ length: pairs.length }, () => pairs[Math.floor(rand() * pairs.length)]);
    const v = stat(computeMetrics(sample));
    if (v !== null && Number.isFinite(v)) values.push(v);
  }
  if (values.length < iterations / 2) return null;
  values.sort((a, b) => a - b);
  return [values[Math.floor(values.length * 0.025)], values[Math.floor(values.length * 0.975)]];
}

// Selective prediction: if the grader may abstain (send to professor), how good are
// the grades it keeps? Returns coverage (share auto-graded) and agreement on those.
export function selective(
  rows: { professor: number; ai: number | null; needsReview: boolean }[],
): { coverage: number; autoN: number; exact: number; within1: number; severe: number } {
  const kept = rows.filter((r) => !r.needsReview && r.ai !== null) as { professor: number; ai: number }[];
  const n = kept.length;
  const share = (k: number) => (n === 0 ? 0 : k / n);
  return {
    coverage: rows.length === 0 ? 0 : n / rows.length,
    autoN: n,
    exact: share(kept.filter((r) => r.ai === r.professor).length),
    within1: share(kept.filter((r) => Math.abs(r.ai - r.professor) <= 1).length),
    severe: share(kept.filter((r) => Math.abs(r.ai - r.professor) >= 2).length),
  };
}

export function cost(inputTokens: number, outputTokens: number, price: { in: number; out: number }): number {
  return (inputTokens * price.in + outputTokens * price.out) / 1_000_000;
}

// USD per 1M tokens, standard paid tier, from https://ai.google.dev/gemini-api/docs/pricing
// (checked 2026-12-01). Free tier costs $0 but has rate limits and may use your data.
export const PRICES: Record<string, { in: number; out: number }> = {
  "gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
  "gemini-2.5-flash": { in: 0.3, out: 2.5 },
  "gemini-3.1-flash-lite": { in: 0.25, out: 1.5 },
  "gemini-3-flash-preview": { in: 0.5, out: 3.0 },
  "gemini-3.5-flash": { in: 1.5, out: 9.0 },
};
