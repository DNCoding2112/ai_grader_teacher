import { generateText } from "ai";
import { getModel } from "./model";
import type { Question } from "./data";

// The grader exactly as it shipped in the starter repo (prompt, digit-parsing and
// default sampling settings untouched). Kept so "before vs after" is measured by
// running the SAME harness on both. Do not improve this file.

export type GradeResult = {
  score: number | null;
  raw: string;
};

export type BaselineDetailed = GradeResult & {
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
};

export async function baselineGradeDetailed(question: Question, answer: string): Promise<BaselineDetailed> {
  const t0 = performance.now();
  const { text, usage } = await generateText({
    model: getModel(),
    prompt: `You are a teaching assistant grading a short answer from an intro data structures course.

Question: ${question.text}
What a good answer covers: ${question.rubricSummary}

Student answer:
${answer}

Give a score from 0 to 4. Start your reply with the score, then explain briefly.`,
  });

  const match = text.match(/\d/);
  const score = match ? Number(match[0]) : null;
  return {
    score: score !== null && score <= 4 ? score : null,
    raw: text,
    latencyMs: performance.now() - t0,
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
  };
}

export async function baselineGradeAnswer(question: Question, answer: string): Promise<GradeResult> {
  const { score, raw } = await baselineGradeDetailed(question, answer);
  return { score, raw };
}
