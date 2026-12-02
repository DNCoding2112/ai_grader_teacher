# eval/holdout.jsonl

30 extra answers I wrote AFTER designing the grader prompt, same shape as `data/answers.jsonl`.

**Caveat: the `professorScore` here is NOT the professor's.** I labelled these myself by applying
`data/rubric.md` as literally as I could. They are a sanity check for overfitting to the 60
(I read all 60 before writing the prompt notes, so the 60 are effectively a dev set), not ground truth.
They deliberately include: broken English, code-only answers, very short correct answers,
long wrong answers, and prompt-injection attempts. Treat agreement on this file as indicative only.
