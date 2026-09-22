// Quiz answer placement (Patch 2). Models writing multiple-choice put the
// correct answer in a consistent slot — usually first — so the model never
// chooses the order: it returns `correct` and `distractors` separately, and
// this code places them. Fix lives in code, not the prompt, because position
// bias recurs every Sunday no matter what the prompt says.

import type { QuizQuestion } from "../lib/digest";

// Deterministic so a re-render never reshuffles.
export function seededShuffle<T>(arr: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    const j = (h >>> 0) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Errors on the raw model shape, fed back through the retry loop. MC
 *  questions must arrive as correct + distractors; options/answer are the
 *  pipeline's to write. Count/type/explanation checks stay in validateDigest. */
export function quizShapeErrors(quiz: any): string[] {
  const errors: string[] = [];
  if (!Array.isArray(quiz)) return errors;
  quiz.forEach((q: any, i: number) => {
    if (q?.type !== "mc") return;
    if ("options" in (q ?? {}) || typeof q?.answer === "number")
      errors.push(
        `quiz[${i}]: mc questions return "correct" and "distractors" — never "options" or an answer index; the pipeline places the correct answer`
      );
    if (typeof q?.correct !== "string" || !q.correct)
      errors.push(`quiz[${i}]: mc question missing "correct" (the right answer, as a string)`);
    if (
      !Array.isArray(q?.distractors) ||
      q.distractors.length < 2 ||
      !q.distractors.every((d: any) => typeof d === "string" && d)
    )
      errors.push(`quiz[${i}]: mc question needs at least 2 non-empty string "distractors"`);
  });
  return errors;
}

/** Convert correct + distractors into the stored options/answer shape.
 *  Distractor order and the correct slot are both seeded shuffles, and the
 *  correct positions are spread across the quiz so they can't cluster by
 *  chance either. Run after quizShapeErrors comes back empty. */
export function placeMcAnswers(quiz: any[], digestId: string): QuizQuestion[] {
  const out = quiz.map((q: any) => ({ ...q }));
  const mc = out.filter((q: any) => q.type === "mc");
  const slots = seededShuffle([0, 1, 2, 3], digestId);
  mc.forEach((q: any, i: number) => {
    const options = seededShuffle<string>(q.distractors, q.item + i);
    const pos = slots[i % slots.length] % (options.length + 1);
    options.splice(pos, 0, q.correct);
    q.options = options;
    q.answer = pos;
    delete q.correct;
    delete q.distractors;
  });
  return out as QuizQuestion[];
}
