import { pool } from "./db";
import { recordConceptResult } from "./skills";

// item_state reads and writes for the reader (PRD §8, §8.0a, §8.1, §9.4).
// Rows are created by the pipeline when an item first publishes; the reader
// only ever updates existing rows, so a write can't invent an item.

export type Reason = "useful" | "interesting" | "well_made";

export interface ItemState {
  mastery: "unseen" | "seen" | "acted" | "verified";
  thumbed: boolean;
  thumb_reason: Reason | null;
  kept: boolean;
  removed: boolean;
}

export async function getStates(ids: string[]): Promise<Record<string, ItemState>> {
  if (!ids.length) return {};
  const { rows } = await pool.query(
    `select item_id, mastery, thumbed, thumb_reason, kept, removed
     from item_state where item_id = any($1::text[])`,
    [ids]
  );
  return Object.fromEntries(rows.map((r: any) => [r.item_id, { ...r, item_id: undefined }]));
}

export type Op =
  | { op: "seen"; ids: string[] }
  | { op: "thumb"; id: string; on: boolean }
  | { op: "reason"; id: string; reason: Reason | null }
  | { op: "done"; id: string; on: boolean }
  | { op: "keep"; id: string; on: boolean }
  | { op: "note"; id: string; note: string }
  | { op: "remove"; id: string; on: boolean }
  | { op: "quiz"; id: string; correct: boolean }
  | { op: "task"; ids: string[] };

const REASONS = new Set(["useful", "interesting", "well_made"]);
const ID = /^[a-z0-9][a-z0-9-]{0,120}$/;

/** Parse an untrusted request body into an Op, or null. */
export function parseOp(body: any): Op | null {
  if (!body || typeof body !== "object") return null;
  const id = typeof body.id === "string" && ID.test(body.id) ? body.id : null;
  const on = body.on === true;
  switch (body.op) {
    case "seen":
    case "task": {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === "string" && ID.test(x)) : [];
      return ids.length && ids.length <= 50 ? { op: body.op, ids } : null;
    }
    case "quiz":
      return id && typeof body.correct === "boolean" ? { op: "quiz", id, correct: body.correct } : null;
    case "thumb":
    case "done":
    case "keep":
    case "remove":
      return id && typeof body.on === "boolean" ? { op: body.op, id, on } : null;
    case "reason":
      return id && (body.reason === null || REASONS.has(body.reason)) ? { op: "reason", id, reason: body.reason } : null;
    case "note":
      return id && typeof body.note === "string" ? { op: "note", id, note: body.note.trim().slice(0, 280) } : null;
  }
  return null;
}

/** Apply one op. Returns the number of rows changed (0 = unknown item or no-op). */
export async function applyOp(op: Op): Promise<number> {
  const q = (sql: string, params: unknown[]) => pool.query(sql, params).then((r) => r.rowCount ?? 0);
  switch (op.op) {
    case "seen":
      // opening an edition: unseen → seen, never downgrading acted/verified
      return q(
        `update item_state set mastery = 'seen', updated_at = now()
         where item_id = any($1::text[]) and mastery = 'unseen'`,
        [op.ids]
      );
    case "thumb":
      // un-thumbing clears the reason too — a reason without a thumb means nothing
      return q(
        `update item_state set thumbed = $2,
           thumbed_at = case when $2 then now() else null end,
           thumb_reason = case when $2 then thumb_reason else null end,
           updated_at = now()
         where item_id = $1`,
        [op.id, op.on]
      );
    case "reason":
      // a reason implies the thumb (the chips only show after one)
      return q(
        `update item_state set thumb_reason = $2, thumbed = true,
           thumbed_at = coalesce(thumbed_at, now()), updated_at = now()
         where item_id = $1`,
        [op.id, op.reason]
      );
    case "done":
      // Done = acted, a neutral "handled" that stops the carry (§8.0c).
      // Undoing returns it to seen; never touches verified.
      return q(
        op.on
          ? `update item_state set mastery = 'acted', updated_at = now()
             where item_id = $1 and mastery <> 'verified'`
          : `update item_state set mastery = 'seen', updated_at = now()
             where item_id = $1 and mastery = 'acted'`,
        [op.id]
      );
    case "keep":
      // Kept is exempt from expiry; un-keeping restarts the 60 days from the
      // item's own edition date, so it lapses as if it had never been kept
      return q(
        op.on
          ? `update item_state set kept = true, kept_at = now(), expires_on = null,
               removed = false, updated_at = now()
             where item_id = $1`
          : `update item_state s set kept = false, kept_at = null,
               expires_on = d.date + 60, updated_at = now()
             from digests d where d.id = s.first_seen and s.item_id = $1`,
        [op.id]
      );
    case "note":
      return q(
        `update item_state set kept_note = nullif($2, ''), updated_at = now()
         where item_id = $1 and kept`,
        [op.id, op.note]
      );
    case "quiz": {
      // §9.4: correct → verified; wrong → back to seen, which returns it to
      // carry-forward. No score is kept anywhere — only the item's state and
      // its concept's review schedule (skills map).
      const n = await q(
        `update item_state set mastery = $2, updated_at = now() where item_id = $1`,
        [op.id, op.correct ? "verified" : "seen"]
      );
      await recordConceptResult([op.id], op.correct);
      return n;
    }
    case "task": {
      // the weekly task's verifies[] (§4.6, §8): doing it verifies its items
      const n = await q(
        `update item_state set mastery = 'verified', updated_at = now() where item_id = any($1::text[])`,
        [op.ids]
      );
      await recordConceptResult(op.ids, true);
      return n;
    }
    case "remove":
      // not a delete — the item stays in its edition (§8.1)
      return q(
        `update item_state set removed = $2, kept = case when $2 then false else kept end,
           updated_at = now()
         where item_id = $1`,
        [op.id, op.on]
      );
  }
}

/** State for an edition's items when signed in; undefined when not, which
 *  is what tells the reader to render without controls. */
export async function statesForEdition(itemIds: string[]): Promise<Record<string, ItemState> | undefined> {
  const { isSignedIn } = await import("./auth");
  if (!(await isSignedIn())) return undefined;
  return getStates(itemIds);
}
