import { describe, expect, it } from "vitest";
import { computeMetrics, quadraticWeightedKappa, selective, confusionMatrix } from "../src/metrics";

const P = (professor: number, ai: number | null) => ({ professor, ai });

describe("metrics", () => {
  it("perfect agreement", () => {
    const pairs = [P(0, 0), P(1, 1), P(2, 2), P(3, 3), P(4, 4)];
    const m = computeMetrics(pairs);
    expect(m.exact).toBe(1);
    expect(m.within1).toBe(1);
    expect(m.severe).toBe(0);
    expect(quadraticWeightedKappa(pairs)).toBeCloseTo(1, 10);
  });

  it("counts a missing AI score as a miss, not a skip", () => {
    const m = computeMetrics([P(4, 4), P(2, null)]);
    expect(m.exact).toBe(0.5);
    expect(m.severe).toBe(0.5);
    expect(m.unscored).toBe(1);
  });

  it("separates lenient from harsh", () => {
    const m = computeMetrics([P(2, 4), P(2, 3), P(3, 2)]);
    expect(m.overGrade).toBeCloseTo(2 / 3);
    expect(m.underGrade).toBeCloseTo(1 / 3);
    expect(m.meanSignedError).toBeCloseTo((2 + 1 - 1) / 3);
    expect(m.severe).toBeCloseTo(1 / 3);
  });

  it("QWK matches a hand-computed value", () => {
    // professor: 0 1 2 ; ai: 0 2 2  -> disagreement only on the middle item (off by 1)
    // observed weighted = (1/16)*1 = 0.0625 ; expected = sum w_ij r_i c_j / n
    // rows (1,1,1), cols (1,0,2): E = (1/3)*[w(0,0)*1 + w(0,2)*2 + w(1,0)*1 + w(1,2)*2 + w(2,0)*1 + w(2,2)*2]
    //   w(i,j)=(i-j)^2/16 : w(0,2)=4/16, w(1,0)=1/16, w(1,2)=1/16, w(2,0)=4/16 -> (8+1+2+4)/16/3 = 15/48 = 0.3125
    // kappa = 1 - 0.0625/0.3125 = 0.8
    expect(quadraticWeightedKappa([P(0, 0), P(1, 2), P(2, 2)])).toBeCloseTo(0.8, 10);
  });

  it("QWK is 0 (no better than chance) when the AI always gives the same score", () => {
    expect(quadraticWeightedKappa([P(0, 3), P(2, 3), P(4, 3)])).toBeCloseTo(0, 10);
  });

  it("QWK is undefined only when both sides are constant", () => {
    expect(quadraticWeightedKappa([P(2, 2), P(2, 2)])).toBeNull();
  });

  it("pass/fail agreement uses the >=3 threshold", () => {
    expect(computeMetrics([P(3, 4), P(2, 3), P(1, 0), P(3, 2)]).passFailAgree).toBe(0.5);
  });

  it("confusion matrix is professor x AI", () => {
    expect(confusionMatrix([P(1, 3)])[1][3]).toBe(1);
  });

  it("selective prediction only scores what the grader keeps", () => {
    const s = selective([
      { professor: 4, ai: 4, needsReview: false },
      { professor: 1, ai: 4, needsReview: true },
      { professor: 2, ai: 3, needsReview: false },
      { professor: 0, ai: null, needsReview: true },
    ]);
    expect(s.coverage).toBe(0.5);
    expect(s.exact).toBe(0.5);
    expect(s.within1).toBe(1);
  });
});
