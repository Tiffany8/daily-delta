"use client";

import { useRef, useState } from "react";
import { post } from "@/components/ItemControls";

// One archive row (PRD §8.1, design/archive.html). Signed in, a left swipe
// reveals Keep / Remove; keyboard focus reveals them too. Remove is
// immediate with no confirmation — it hides the row, it doesn't delete the
// item, which stays in its edition. Keep is offered here and not in the
// daily, so it can't turn into "save for later".

const OPEN = 152; // px — the width of the two buttons

export function ArchiveRow({
  id,
  href,
  tag,
  headline,
  date,
  kept: keptInitial,
  editable,
}: {
  id: string;
  href: string;
  tag: string;
  headline: string;
  date: string;
  kept: boolean;
  editable: boolean;
}) {
  const [kept, setKept] = useState(keptInitial);
  const [gone, setGone] = useState(false);
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; base: number; moved: boolean } | null>(null);

  if (gone) return null;

  const row = (
    <a
      className={`archive-row${kept ? " kept" : ""}`}
      href={href}
      style={editable ? { transform: `translateX(${-dx}px)` } : undefined}
      onClick={(e) => {
        // a drag that ends over the row isn't a tap
        if (drag.current?.moved || dx > 0) {
          e.preventDefault();
          if (!drag.current?.moved) setDx(0);
        }
      }}
    >
      <span className={`dot dot-${tag}`} />
      <span className="headline">{headline}</span>
      <span className="row-date">{date}</span>
    </a>
  );
  if (!editable) return row;

  async function toggleKeep() {
    const next = !kept;
    setKept(next);
    setDx(0);
    if (!(await post({ op: "keep", id, on: next }))) setKept(!next);
  }

  async function remove() {
    setGone(true);
    if (!(await post({ op: "remove", id, on: true }))) setGone(false);
  }

  return (
    <div
      className={`swipe${dx > 0 ? " open" : ""}`}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, base: dx, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const mx = d.x - e.clientX;
        if (!d.moved && Math.abs(mx) < 8) return;
        if (!d.moved && Math.abs(e.clientY - d.y) > Math.abs(mx)) {
          drag.current = null; // a vertical scroll, not a swipe
          return;
        }
        d.moved = true;
        setDx(Math.max(0, Math.min(OPEN, d.base + mx)));
      }}
      onPointerUp={() => {
        if (drag.current?.moved) setDx((v) => (v > OPEN / 2 ? OPEN : 0));
        setTimeout(() => (drag.current = null), 0);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDx((v) => (v > OPEN / 2 ? OPEN : 0));
      }}
      onFocus={(e) => {
        if ((e.target as HTMLElement).tagName === "BUTTON") setDx(OPEN);
      }}
    >
      <div className="swipe-actions" aria-label="Row actions">
        <button type="button" className="swipe-keep" onClick={toggleKeep}>
          {kept ? "Unkeep" : "Keep"}
        </button>
        <button type="button" className="swipe-remove" onClick={remove}>
          Remove
        </button>
      </div>
      {row}
      {/* laptops: the same two actions on hover — swiping with a mouse isn't
          discoverable (her review: Kept looked impossible to fill) */}
      <span className="hover-actions">
        <button type="button" onClick={toggleKeep}>
          {kept ? "Unkeep" : "Keep"}
        </button>
        <button type="button" onClick={remove}>
          Remove
        </button>
      </span>
    </div>
  );
}
