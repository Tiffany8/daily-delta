"use client";

import { useEffect, useState } from "react";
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

export function ItemControls({ id, initial }: { id: string; initial: ItemState }) {
  const [done, setDone] = useState(initial.mastery === "acted");
  const [thumbed, setThumbed] = useState(initial.thumbed);
  const [reason, setReason] = useState<Reason | null>(initial.thumb_reason);
  // chips show right after a thumb, and stay while a reason is set;
  // a bare thumb from an earlier visit doesn't nag for one
  const [asking, setAsking] = useState(false);
  const verified = initial.mastery === "verified";

  async function toggleDone() {
    const next = !done;
    setDone(next);
    if (!(await post({ op: "done", id, on: next }))) setDone(!next);
  }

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
    if (!(await post({ op: "reason", id, reason: next }))) setReason(prev);
  }

  return (
    <div className="item-controls">
      <div className="control-row">
        {!verified && (
          <button
            type="button"
            className={`done-btn${done ? " on" : ""}`}
            aria-label={done ? "Done — tap to undo" : "Done"}
            title="Done"
            aria-pressed={done}
            onClick={toggleDone}
          >
            <Check />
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
      {thumbed && (asking || reason) && (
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
