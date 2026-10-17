"use client";

import { useEffect, useState } from "react";
import type { QuizQuestion } from "@/lib/digest";
import { post } from "@/components/ItemControls";

// The interactive weekly quiz (PRD §4.6, §9.4; design/weekly.html). One
// question at a time. Multiple choice grades here against the stored answer;
// short answers go to /api/quiz, where a model grades the idea and explains
// why. Each answer moves its item to verified (right) or back to seen (wrong).
//
// No score, no history, no streak (§4.6) — "2 of 5" is where you are, not how
// you did. What you answered is remembered in this browser only, so a reload
// doesn't wipe it; the item states are the record that matters, and those are
// server-side.

type Answer =
  | { kind: "mc"; choice: number }
  | { kind: "short"; text: string; verdict: "correct" | "partly" | "incorrect"; explanation: string };

const VERDICT = { correct: "Got it.", partly: "Partly.", incorrect: "Not quite." } as const;

function load(key: string): Record<number, Answer> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}");
  } catch {
    return {};
  }
}

export function Quiz({ digestId, questions }: { digestId: string; questions: QuizQuestion[] }) {
  const key = `quiz:${digestId}`;
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [at, setAt] = useState(0);
  const [draft, setDraft] = useState("");
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = load(key);
    setAnswers(saved);
    const firstOpen = questions.findIndex((_, i) => !saved[i]);
    setAt(firstOpen === -1 ? 0 : firstOpen);
  }, [key, questions]);

  function record(i: number, a: Answer) {
    setAnswers((prev) => {
      const next = { ...prev, [i]: a };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  const q = questions[at];
  const answered = answers[at];

  function pick(choice: number) {
    if (answered) return;
    record(at, { kind: "mc", choice });
    post({ op: "quiz", id: q.item, correct: choice === q.answer });
  }

  async function grade() {
    const text = draft.trim();
    if (!text || grading) return;
    setGrading(true);
    setError("");
    try {
      const res = await fetch("/api/quiz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ digestId, index: at, answer: text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "grading failed");
      record(at, { kind: "short", text, verdict: body.verdict, explanation: body.explanation });
      setDraft("");
    } catch (e: any) {
      setError(e?.message === "sign in" ? "Sign in to have short answers graded." : "Couldn’t grade that just now — try again.");
    } finally {
      setGrading(false);
    }
  }

  return (
    <div className="quiz-block">
      <div className="quiz-head">
        <span className="section-label">Check yourself</span>
        <span className="quiz-pos">
          {at + 1} of {questions.length}
        </span>
      </div>
      <div className="quiz-bar">
        <div style={{ width: `${((at + 1) / questions.length) * 100}%` }} />
      </div>

      <p className="quiz-q">{q.prompt}</p>

      {q.type === "mc" && (
        <div className="quiz-choices">
          {q.options!.map((o, j) => {
            const state =
              answered?.kind === "mc"
                ? j === q.answer
                  ? " right"
                  : j === answered.choice
                    ? " picked"
                    : " dim"
                : "";
            return (
              <button key={j} type="button" className={`quiz-choice${state}`} onClick={() => pick(j)} disabled={!!answered}>
                {o}
              </button>
            );
          })}
        </div>
      )}

      {q.type === "short" && !answered && (
        <div className="quiz-short">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="In your own words — a sentence or two is plenty."
            aria-label="Your answer"
          />
          <button type="button" className="quiz-check" onClick={grade} disabled={!draft.trim() || grading}>
            {grading ? "Reading your answer…" : "Check"}
          </button>
          {error && <p className="quiz-error">{error}</p>}
        </div>
      )}

      {answered?.kind === "mc" && (
        <div className="quiz-explain">
          <p>
            <strong>{q.options![q.answer as number]}.</strong> {q.explanation}
          </p>
        </div>
      )}

      {answered?.kind === "short" && (
        <>
          <p className="quiz-yours">{answered.text}</p>
          <div className={`quiz-explain ${answered.verdict}`}>
            <p>
              <strong>{VERDICT[answered.verdict]}</strong> {answered.explanation}
            </p>
          </div>
          {typeof q.answer === "string" && (
            <details className="quiz-answer">
              <summary>Reference answer</summary>
              <div className="explanation">{q.answer}</div>
            </details>
          )}
        </>
      )}

      <div className="quiz-nav">
        {at > 0 && (
          <button type="button" className="quiz-step" onClick={() => setAt(at - 1)}>
            ‹ Back
          </button>
        )}
        {at < questions.length - 1 ? (
          <button type="button" className="quiz-step next" onClick={() => setAt(at + 1)} disabled={!answered}>
            Next ›
          </button>
        ) : (
          answered && <span className="quiz-end">That’s the quiz.</span>
        )}
      </div>
    </div>
  );
}

/** The weekly task's Mark done (design/weekly.html): verifies its items. */
export function TaskDone({ verifies }: { verifies: string[] }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`task-done${done ? " on" : ""}`}
      disabled={done || !verifies.length}
      onClick={async () => {
        setDone(true);
        if (!(await post({ op: "task", ids: verifies }))) setDone(false);
      }}
    >
      {done ? "Done ✓" : "Mark done"}
    </button>
  );
}
