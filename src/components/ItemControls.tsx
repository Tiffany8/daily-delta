"use client";

import { useEffect, useRef, useState } from "react";
import type { ItemState, Reason } from "@/lib/state";

// Done + thumb + reason chips (PRD §8.0a, §8.0c, §9.4; design/today-light.html).
// Optimistic: the tap shows at once, and a failed write puts it back. There
// is no downvote and no dismiss anywhere — the thumb is the only signal, and
// absence of one means nothing.

export async function post(body: object): Promise<boolean> {
  try {
    const res = await fetch("/api/state", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const REASONS: { value: Reason; label: string }[] = [
  { value: "useful", label: "Useful" },
  { value: "interesting", label: "Interesting" },
  { value: "well_made", label: "Well made" },
];

function Thumb() {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true">
      <path
        d="M5.5 15.5V7.6l3-5a1.4 1.4 0 0 1 2.6.9l-.5 3.1h3.3a1.4 1.4 0 0 1 1.4 1.7l-1 5a1.4 1.4 0 0 1-1.4 1.2H5.5Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M5.5 7.8H2.9v7.7h2.6" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

// Done as an icon, matched to the thumb in size and stroke (her call
// 2026-10-16: a word beside an icon read as an accident, not a pair).
function Check() {
  return (
    <svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">
      <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.3" />
      <path d="M5.8 9.2l2.2 2.2 4.3-4.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Two separate tools, placed apart on purpose (her call): ✓ Done sits at the
// top-right of the item, a status for the whole thing; the thumb sits at the
// bottom, where you've read it and have an opinion. Side by side they read
// as two answers to one question — they aren't (PRD §8.0a vs §8.0c).

const STILL_OPEN_EVENT = "diff:still-open-done";

/** ✓ Done at the top of an item. Says what it did, briefly, each time. */
export function DoneButton({ id, initial }: { id: string; initial: ItemState }) {
  const [done, setDone] = useState(initial.mastery === "acted");
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(""), 3500);
    return () => clearTimeout(t);
  }, [said]);
  if (initial.mastery === "verified") return null;

  async function toggle() {
    const next = !done;
    setDone(next);
    setSaid(next ? "Done — won’t show up in Still open again" : "Undone — it can show up in Still open again");
    if (!(await post({ op: "done", id, on: next }))) {
      setDone(!next);
      setSaid("");
    }
  }

  return (
    <span className="done-top">
      {said && (
        <span className="control-said" role="status">
          {said}
        </span>
      )}
      <button
        type="button"
        className={`done-btn${done ? " on" : ""}`}
        aria-label={done ? "Done — tap to undo" : "Done"}
        title="Done"
        aria-pressed={done}
        onClick={toggle}
      >
        <Check />
      </button>
    </span>
  );
}

/** ✓ on a Still open row: the item stops following you, and the row goes. */
export function StillOpenDone({ id }: { id: string }) {
  return (
    <button
      type="button"
      className="done-btn still-open-done"
      aria-label="Done — remove from Still open"
      title="Done"
      onClick={async (e) => {
        // the row is a <summary>; don't let the tap also open it
        e.preventDefault();
        e.stopPropagation();
        const row = (e.currentTarget as HTMLElement).closest("details");
        if (row) row.hidden = true;
        window.dispatchEvent(new CustomEvent(STILL_OPEN_EVENT));
        if (!(await post({ op: "done", id, on: true }))) {
          if (row) row.hidden = false;
          window.dispatchEvent(new CustomEvent(STILL_OPEN_EVENT, { detail: -1 }));
        }
      }}
    >
      <Check />
    </button>
  );
}

/** "N still open", kept true as rows are cleared. */
export function StillOpenCount({ initial, suffix = "" }: { initial: number; suffix?: string }) {
  const [n, setN] = useState(initial);
  useEffect(() => {
    const on = (e: Event) => setN((v) => v - ((e as CustomEvent).detail === -1 ? -1 : 1));
    window.addEventListener(STILL_OPEN_EVENT, on);
    return () => window.removeEventListener(STILL_OPEN_EVENT, on);
  }, []);
  return <>{`${n}${suffix}`}</>;
}

/** The thumb, at the bottom of an item, with its one-time reason question. */
export function ThumbControls({ id, initial }: { id: string; initial: ItemState }) {
  const [thumbed, setThumbed] = useState(initial.thumbed);
  const [reason, setReason] = useState<Reason | null>(initial.thumb_reason);
  // The chips are a question asked once, right after the thumb — not a
  // permanent second row. Picking a reason, or tapping anywhere else, folds
  // them away; the chosen reason rests as one small word beside the thumb.
  const [asking, setAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!asking) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setAsking(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [asking]);

  async function toggleThumb() {
    const next = !thumbed;
    setThumbed(next);
    setAsking(next);
    if (!next) setReason(null);
    if (!(await post({ op: "thumb", id, on: next }))) {
      setThumbed(!next);
      setAsking(false);
    }
  }

  async function pick(r: Reason) {
    const prev = reason;
    const next = reason === r ? null : r;
    setReason(next);
    setAsking(false);
    if (!(await post({ op: "reason", id, reason: next }))) setReason(prev);
  }

  const label = REASONS.find((r) => r.value === reason)?.label;

  return (
    <div className="item-controls" ref={root}>
      <div className="control-row">
        {thumbed && label && !asking && (
          <button type="button" className="reason-word" onClick={() => setAsking(true)} aria-label={`Landed as ${label} — change`}>
            {label.toLowerCase()}
          </button>
        )}
        <button
          type="button"
          className={`thumb-btn${thumbed ? " on" : ""}`}
          aria-label="Thumbs up"
          title="Thumbs up"
          aria-pressed={thumbed}
          onClick={toggleThumb}
        >
          <Thumb />
        </button>
      </div>
      {thumbed && asking && (
        <div className="reason-chips">
          <span className="what-landed">what landed?</span>
          {REASONS.map((r) => (
            <button
              key={r.value}
              type="button"
              className={`reason-chip${reason === r.value ? " on" : ""}`}
              aria-pressed={reason === r.value}
              onClick={() => pick(r.value)}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Opening an edition marks its unseen items seen (§9.4). Client-side and
 *  signed-in only, so link previews and prefetchers never count as a read. */
export function SeenMarker({ ids }: { ids: string[] }) {
  useEffect(() => {
    if (ids.length) post({ op: "seen", ids });
  }, [ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
