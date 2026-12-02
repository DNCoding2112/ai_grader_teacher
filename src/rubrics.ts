import type { Question } from "./data";

// The professor's full rubric (data/rubric.md) plus a per-question checklist.
// The starter grader only saw the one-line `rubricSummary`, so it never saw what
// separates a 2 from a 3 from a 4. This is embedded (not read from disk at runtime)
// so the grader has no file-system dependency; tests/rubrics.test.ts checks that it
// stays identical to data/rubric.md.

export type RubricPart = {
  id: string;
  description: string;
  // Used for a consistency check between the model's checklist and its score.
  requiredAt3: boolean; // must be at least "vague" for a score of 3+
  requiredAt4: boolean; // must be "explained" for a score of 4
};

export type QuestionRubric = {
  levels: Record<0 | 1 | 2 | 3 | 4, string>;
  parts: RubricPart[];
  // Calibration notes: how the rubric levels apply to common answer patterns.
  // HONESTY NOTE: these were written AFTER reading all 60 labelled answers, so the
  // 60 are a development set, not a clean test set. Reported numbers on them are
  // optimistic; the held-out set in eval/holdout.jsonl (written afterwards, and
  // labelled by rubric not by the professor) exists to check for that.
  notes: string[];
  // Synthetic anchor answers (authored from scratch, none copied from the data).
  anchors: { score: number; answer: string }[];
};

export const RUBRICS: Record<string, QuestionRubric> = {
  q1: {
    levels: {
      4: "Explains that the hash function turns the key into a slot, so you jump straight there instead of searching. Also explains when it slows down: many keys landing in the same slot (collisions), from a bad hash function or a table that's too full. Mentions the worst case is checking every item, O(n), or that resizing fixes a full table.",
      3: 'Both parts are there, but one is vague. For example, "it gets slow with collisions" with no idea what causes them.',
      2: "Gets only one part right. Usually explains the fast part and skips or gets wrong the slow part.",
      1: "Mentions hashing or keys but doesn't really explain anything, or has a big mistake (like saying hash tables are sorted).",
      0: "Wrong, blank, or not about the question.",
    },
    parts: [
      {
        id: "fast",
        description: "FAST PART: the hash function maps the key to a slot/index so lookup jumps straight there instead of searching",
        requiredAt3: true,
        requiredAt4: true,
      },
      {
        id: "slow",
        description: "SLOW PART: it slows down when many keys land in the same slot (collisions), because of a bad hash function or a table that is too full",
        requiredAt3: true,
        requiredAt4: true,
      },
      {
        id: "depth",
        description: "DEPTH: worst case is checking every item, O(n), or resizing fixes a too-full table",
        requiredAt3: false,
        requiredAt4: true,
      },
    ],
    notes: [
      "A true statement that only names the topic ('it's fast because of hashing', 'it's O(1)') is not an explanation of the fast part.",
      "A wrong reason for the slow case (e.g. 'long strings', 'when you delete', 'when the table is big') counts as the slow part being wrong, not vague.",
      "Saying keys are stored sorted / looked up by binary search is the big mistake from level 1.",
      "'Gets slow with collisions' with no sense of why collisions happen or what they cost is the standard level-3 example.",
    ],
    anchors: [
      { score: 4, answer: "hash(key) gives the array index so you jump straight to the bucket, no scanning, O(1) on average. It slows down when many keys collide in one bucket, e.g. a bad hash function or a table that's too full, and in the worst case everything is in one bucket so it's O(n). Resizing keeps buckets short." },
      { score: 3, answer: "The hash function tells you where the key is stored so you don't search everything. It gets slow if there are lots of collisions." },
      { score: 2, answer: "The key is hashed to an index so you go directly to it instead of looping." },
      { score: 1, answer: "Hash tables are fast because the keys are kept sorted, so it's like binary search." },
      { score: 0, answer: "Arrays are stored in contiguous memory." },
    ],
  },
  q2: {
    levels: {
      4: "Gives a real reason tied to cost: lots of inserts or deletes at the front or in the middle, which a linked list does without shifting everything over (once you're at the node). Also names a downside: no fast access by index, so getting the 500th item means walking 500 nodes.",
      3: "A good reason, but no downside mentioned.",
      2: 'A vague reason, like "it\'s dynamic" or "you don\'t need to know the size", without saying why that matters.',
      1: "Confused or mostly wrong, but shows some idea of what a linked list is.",
      0: "Wrong, blank, or not about the question.",
    },
    parts: [
      {
        id: "reason",
        description: "REASON: a real cost-based reason, i.e. many inserts/deletes at the front or middle that avoid shifting elements (a vague 'it's dynamic/flexible' does NOT count)",
        requiredAt3: true,
        requiredAt4: true,
      },
      {
        id: "downside",
        description: "DOWNSIDE: names that there is no fast access by index (reaching the n-th item means walking n nodes)",
        requiredAt3: false,
        requiredAt4: true,
      },
    ],
    notes: [
      "'It's dynamic', 'it can grow', 'you don't know the size', 'it's more flexible' are level 2 unless the student says why that matters (cost of resizing/shifting).",
      "Any claim that linked lists give fast/O(1) access by index, use less memory than arrays, or are generally faster is a misconception, not a reason.",
      "'Arrays are better, I wouldn't pick a linked list' does not answer the question (no reason given).",
      "The reason must be about operations on a linked list that are cheap (insert/delete at known position, front insert/removal, queues). Naming a use case (queue, playlist, undo history) with the shifting-cost reasoning counts.",
    ],
    anchors: [
      { score: 4, answer: "When there are lots of inserts and deletes in the middle, like a playlist: a linked list just relinks pointers instead of shifting every later element. The downside is no indexing, so getting item 500 means walking 500 nodes." },
      { score: 3, answer: "A queue where you remove from the front a lot: a linked list does that in O(1) while an array has to shift everything left." },
      { score: 2, answer: "When you don't know how many elements you'll have, because it can grow." },
      { score: 1, answer: "Linked lists are better because you can get to any element instantly through the pointers." },
      { score: 0, answer: "Arrays are always better so I'd never use a linked list." },
    ],
  },
  q3: {
    levels: {
      4: "The function keeps calling itself, each call adds a frame to the call stack, and eventually the stack runs out: a stack overflow (a RecursionError in Python). The fix is a base case that returns without recursing, and each call has to move closer to it.",
      3: "Gets both the stack overflow and the base case fix, but doesn't say each call has to move toward the base case.",
      2: "Gets only one of the two parts.",
      1: 'Vague. "It runs forever" or "infinite loop", with no fix.',
      0: "Wrong, blank, or not about the question.",
    },
    parts: [
      {
        id: "overflow",
        description: "WHAT HAPPENS: it keeps calling itself, frames pile up on the call stack, and the stack runs out (stack overflow / RecursionError). 'Runs forever / infinite loop' alone is vague, not explained",
        requiredAt3: true,
        requiredAt4: true,
      },
      {
        id: "fix",
        description: "FIX: add a base case that returns without recursing",
        requiredAt3: true,
        requiredAt4: true,
      },
      {
        id: "progress",
        description: "PROGRESS: each recursive call must move closer to the base case",
        requiredAt3: false,
        requiredAt4: true,
      },
    ],
    notes: [
      "Naming 'stack overflow' counts as the what-happens part. 'It crashes' / 'it gives an error' / 'infinite loop' without the stack is vague.",
      "Overflowing the heap, or claiming the language/compiler adds a base case or silently returns, is wrong, not vague.",
      "Fix = a base case/stopping condition. 'Use a loop instead' is not the asked-for fix.",
      "Short code that shows the missing base case, the failure and a base case that shrinks the input can earn a 4.",
    ],
    anchors: [
      { score: 4, answer: "It never stops calling itself; every call pushes a frame on the call stack until it overflows (RecursionError in Python). Add a base case that returns directly, and make each call move toward it, like f(n-1)." },
      { score: 3, answer: "Infinite recursion ends in a stack overflow. You fix it by adding a base case that returns without calling itself." },
      { score: 2, answer: "You need to add a base case." },
      { score: 1, answer: "It loops forever." },
      { score: 0, answer: "Nothing bad happens, the interpreter adds a return for you." },
    ],
  },
};

// For a question id we don't know, fall back to the one-line summary and a generic 0-4 scale.
export function getRubric(question: Question): QuestionRubric {
  const known = RUBRICS[question.id];
  if (known) return known;
  return {
    levels: {
      4: `Fully correct and complete: ${question.rubricSummary}`,
      3: "Mostly correct and complete, but one part is vague or one detail is missing.",
      2: "Gets only one of the required parts right.",
      1: "Vague, confused, or contains a big mistake, but shows some relevant idea.",
      0: "Wrong, blank, or not about the question.",
    },
    parts: [{ id: "content", description: question.rubricSummary, requiredAt3: true, requiredAt4: true }],
    notes: [],
    anchors: [],
  };
}
