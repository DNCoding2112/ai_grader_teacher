import { mkdirSync, writeFileSync } from "node:fs";
import { loadAnswers, loadQuestions } from "./data";
import { gradeAnswer } from "./grader";
import { computeMetrics } from "./metrics";

// Grades every answer once with the current gradeAnswer() and saves the results,
// then prints the headline agreement numbers. (For before/after, cost and latency,
// use `npm run compare`.)
const questions = loadQuestions();
const answers = loadAnswers();

const results = [];
for (const a of answers) {
  const question = questions.find((q) => q.id === a.questionId)!;
  const result = await gradeAnswer(question, a.answer);
  results.push({ id: a.id, professorScore: a.professorScore, aiScore: result.score, raw: result.raw });
  process.stdout.write(".");
}

mkdirSync("results", { recursive: true });
writeFileSync("results/latest.json", JSON.stringify(results, null, 2));
const m = computeMetrics(results.map((r) => ({ professor: r.professorScore, ai: r.aiScore })));
console.log(`\nGraded ${results.length} answers. Saved to results/latest.json`);
console.log(`exact ${(m.exact * 100).toFixed(1)}%  within-1 ${(m.within1 * 100).toFixed(1)}%  QWK ${m.qwk?.toFixed(3) ?? "n/a"}  (${m.unscored} without a score)`);
