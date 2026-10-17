import { callModel, parseJson } from "@/pipeline/model";
import { getEdition, getItemContent } from "./queries";
import { applyOp } from "./state";

// Short-answer grading (PRD §9.4): the one place the reader talks to a
// model. The grade is checked against the item's own content plus the
// reference answer the weekly stored, and the reply explains *why* — a bare
// right/wrong teaches nothing. Correct → the item goes verified; otherwise
// back to seen, which returns it to carry-forward.

// Grading is a judgment with a reference answer in hand, not open-ended
// selection — Sonnet 5.5 answers in seconds where the select model takes
// minutes, and she's waiting on the tap.
const GRADE_MODEL = process.env.GRADE_MODEL ?? "anthropic/claude-sonnet-5.5";

export type Verdict = "correct" | "partly" | "incorrect";

const SYSTEM = `You grade one short answer on a personal weekly quiz about AI engineering. The reader is a working engineer with a research background; the quiz checks whether she understood a concept, not whether she remembers wording.

You get the question, a reference answer, the stored explanation, the source item it came from, and her answer.

Grade the idea, not the phrasing. "correct" = she has the essential point, in any words. "partly" = right direction but missing the part that makes it matter. "incorrect" = misses or contradicts the point. An answer that is different from the reference but defensibly right from the source material is correct — say so.

Then explain in 2–4 sentences, speaking to her as "you": what her answer got right, what it missed, and why the missing part matters. Never just restate the reference answer. No praise padding, no grade inflation.

Reply with ONE JSON object and nothing else: {"verdict": "correct" | "partly" | "incorrect", "explanation": "..."}`;

export async function gradeShort(opts: {
  digestId: string;
  index: number;
  answer: string;
}): Promise<{ verdict: Verdict; explanation: string } | { error: string; status: number }> {
  const answer = opts.answer.trim().slice(0, 2000);
  if (!answer) return { error: "empty answer", status: 400 };
  const edition = await getEdition(opts.digestId);
  const q = edition?.data.quiz?.[opts.index];
  if (!q || q.type !== "short") return { error: "no such short-answer question", status: 404 };
  const item = await getItemContent(q.item);

  const source = item
    ? JSON.stringify(
        {
          headline: item.headline,
          why_it_matters: item.why_it_matters,
          primer: item.primer ?? null,
          sources: (item.sources ?? []).map((s: any) => s.name),
        },
        null,
        1
      )
    : "(source item not found — grade against the reference answer and explanation)";

  const { verdict, explanation } = await judge({
    prompt: q.prompt,
    reference: typeof q.answer === "string" ? q.answer : null,
    explanation: q.explanation,
    source,
    answer,
  });
  await applyOp({ op: "quiz", id: q.item, correct: verdict === "correct" });
  return { verdict, explanation: explanation || q.explanation };
}

/** The model judgment alone — no database, so it can be exercised directly. */
export async function judge(opts: {
  prompt: string;
  reference: string | null;
  explanation: string;
  source: string;
  answer: string;
}): Promise<{ verdict: Verdict; explanation: string }> {
  const call = await callModel({
    model: GRADE_MODEL,
    system: SYSTEM,
    maxOutputTokens: 4000,
    timeoutMs: 90_000,
    messages: [
      {
        role: "user",
        content: `QUESTION\n${opts.prompt}\n\nREFERENCE ANSWER\n${opts.reference ?? "(none stored)"}\n\nSTORED EXPLANATION\n${opts.explanation}\n\nSOURCE ITEM\n${opts.source}\n\nHER ANSWER\n${opts.answer}`,
      },
    ],
  });
  const parsed = parseJson<{ verdict?: string; explanation?: string }>(call.text);
  const verdict: Verdict =
    parsed.verdict === "correct" || parsed.verdict === "partly" ? parsed.verdict : "incorrect";
  return { verdict, explanation: String(parsed.explanation ?? "").trim() };
}
