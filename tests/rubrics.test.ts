import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RUBRICS, getRubric } from "../src/rubrics";
import { loadAnswers, loadQuestions } from "../src/data";

// The grader embeds the professor's rubric. This test fails if it drifts from data/rubric.md.
describe("rubric stays in sync with data/rubric.md", () => {
  const md = readFileSync("data/rubric.md", "utf8");
  const sections = md.split(/^## /m).slice(1);

  it("has a section for every embedded question", () => {
    expect(sections).toHaveLength(Object.keys(RUBRICS).length);
  });

  for (const [i, id] of Object.keys(RUBRICS).entries()) {
    it(`${id}: every level text matches`, () => {
      const section = sections[i];
      for (const level of [0, 1, 2, 3, 4] as const) {
        const m = section.match(new RegExp(`^- \\*\\*${level}:\\*\\* (.+)$`, "m"));
        expect(m, `level ${level} missing in rubric.md`).toBeTruthy();
        expect(RUBRICS[id].levels[level]).toBe(m![1].trim());
      }
    });
  }
});

describe("data sanity", () => {
  it("every answer points at a real question and has a 0-4 score", () => {
    const ids = new Set(loadQuestions().map((q) => q.id));
    for (const a of loadAnswers()) {
      expect(ids.has(a.questionId)).toBe(true);
      expect([0, 1, 2, 3, 4]).toContain(a.professorScore);
    }
  });

  it("holdout answers are valid too", () => {
    const ids = new Set(loadQuestions().map((q) => q.id));
    const hold = loadAnswers("eval/holdout.jsonl");
    expect(hold.length).toBe(30);
    for (const a of hold) expect(ids.has(a.questionId)).toBe(true);
  });

  it("unknown questions fall back to a generic rubric instead of crashing", () => {
    const r = getRubric({ id: "q99", text: "x", rubricSummary: "y" });
    expect(r.parts.length).toBe(1);
  });
});
