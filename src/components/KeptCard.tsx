"use client";

import { useState } from "react";
import { post } from "@/components/ItemControls";

// One Kept-shelf card (design/kept.html). The note is past tense — "what
// this changed", not "read later" (PRD §8.1) — and the placeholder says so.
// ✕ un-keeps: the item returns to the archive on its normal 60-day clock.

export function KeptCard({
  id,
  href,
  tag,
  headline,
  date,
  note: noteInitial,
  editable,
}: {
  id: string;
  href: string;
  tag: string;
  headline: string;
  date: string;
  note: string | null;
  editable: boolean;
}) {
  const [gone, setGone] = useState(false);
  const [note, setNote] = useState(noteInitial ?? "");
  const [saved, setSaved] = useState(noteInitial ?? "");
  if (gone) return null;

  async function unkeep() {
    setGone(true);
    if (!(await post({ op: "keep", id, on: false }))) setGone(false);
  }

  async function saveNote() {
    if (note.trim() === saved) return;
    if (await post({ op: "note", id, note })) setSaved(note.trim());
  }

  return (
    <div className="kept-card">
      <div className="kept-head">
        <a className={`tag-chip tag-${tag}`} href={`/archive?tag=${tag}`}>
          {tag}
        </a>
        <span className="kept-date">{date}</span>
        {editable && (
          <button type="button" className="unkeep" aria-label="Remove from kept" onClick={unkeep}>
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <a className="kept-headline" href={href}>
        {headline}
      </a>
      {editable ? (
        <input
          className="kept-note"
          value={note}
          maxLength={280}
          placeholder="What did this change? (optional)"
          aria-label="What this changed"
          onChange={(e) => setNote(e.target.value)}
          onBlur={saveNote}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      ) : (
        saved && <p className="kept-note-text">{saved}</p>
      )}
    </div>
  );
}
