import { pool } from "./db";

// The skills map (BUILD step 7): a pipeline input first, a view second.
// Concepts are what quiz-worthy items teach. A concept's state comes from its
// items' item_state (seen / acted) plus the review schedule on the concept
// (verified, failed, next review). The pipeline reads it in two places:
//   - the weekly quiz writer: weight toward concepts acted-but-unproven,
//     recently missed, or due for review — and resurface due ones even from
//     earlier weeks (spaced repetition)
//   - the select stage: no primer for a proven concept; a primer for one just
//     missed; a shift in a topic with nothing proven outranks a fifth item in a
//     dense one
// No score, no streak, no percentage anywhere (PRD §4.6).

const INTERVALS = [7, 14, 30, 60]; // days between reviews after each correct answer

export function conceptSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

type Q = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> };

/** Link an item to its concept, creating the concept on first sight. */
export async function linkConcept(db: Q, itemId: string, name: string, topic: string | null) {
  const clean = name.trim().toLowerCase().slice(0, 80);
  const id = conceptSlug(clean);
  if (!id) return;
  await db.query(
    `insert into concepts (id, name, topic) values ($1, $2, $3) on conflict (id) do nothing`,
    [id, clean, topic]
  );
  await db.query(
    `insert into item_concepts (item_id, concept_id) values ($1, $2) on conflict do nothing`,
    [itemId, id]
  );
}

/** A quiz answer (or a finished task) about these items moves their concepts'
 *  review schedule: right → verified, next interval; wrong → failed, due now. */
export async function recordConceptResult(itemIds: string[], correct: boolean) {
  if (!itemIds.length) return;
  if (correct) {
    const { rows } = await pool.query(
      `select id, interval_days from concepts
       where id in (select concept_id from item_concepts where item_id = any($1::text[]))`,
      [itemIds]
    );
    for (const r of rows) {
      const next =
        r.interval_days == null
          ? INTERVALS[0]
          : INTERVALS.find((d) => d > r.interval_days) ?? INTERVALS[INTERVALS.length - 1];
      await pool.query(
        `update concepts set last_verified_at = now(), interval_days = $2,
           next_review_on = current_date + $2::int where id = $1`,
        [r.id, next]
      );
    }
  } else {
    await pool.query(
      `update concepts set last_failed_at = now(), interval_days = null, next_review_on = current_date
       where id in (select concept_id from item_concepts where item_id = any($1::text[]))`,
      [itemIds]
    );
  }
}

export type ConceptState = "seen" | "acted" | "verified" | "missed" | "unseen";

export interface ConceptRow {
  id: string;
  name: string;
  topic: string | null;
  state: ConceptState;
  due: boolean;
  last_verified_at: string | null;
  last_failed_at: string | null;
  next_review_on: string | null;
  created_at: string;
  items: { id: string; headline: string; edition: string }[];
}

export async function getConcepts(): Promise<ConceptRow[]> {
  const { rows } = await pool.query(`
    select c.id, c.name, c.topic, c.created_at::text,
           c.last_verified_at::text, c.last_failed_at::text, c.next_review_on::text,
           (c.next_review_on is not null and c.next_review_on <= current_date) as due,
           bool_or(s.mastery = 'acted') as any_acted,
           bool_or(s.mastery in ('seen','acted','verified')) as any_seen,
           json_agg(json_build_object('id', s.item_id, 'edition', s.first_seen, 'headline', it.item->>'headline')
                    order by d.date desc) as items
    from concepts c
    join item_concepts ic on ic.concept_id = c.id
    join item_state s on s.item_id = ic.item_id
    join digests d on d.id = s.first_seen
    cross join lateral (
      select i as item from jsonb_array_elements(d.data->'items') i where i->>'id' = s.item_id limit 1
    ) it
    group by c.id
    order by c.topic nulls last, c.name
  `);
  return rows.map((r: any) => {
    const failedSinceVerified =
      r.last_failed_at && (!r.last_verified_at || r.last_failed_at > r.last_verified_at);
    const state: ConceptState = failedSinceVerified
      ? "missed"
      : r.last_verified_at
        ? "verified"
        : r.any_acted
          ? "acted"
          : r.any_seen
            ? "seen"
            : "unseen";
    return { ...r, state, items: r.items ?? [] };
  });
}

/** For the select stage: existing names to reuse, and what needs/doesn't need a primer. */
export async function selectSkillsSection(): Promise<string> {
  const cs = await getConcepts();
  if (!cs.length) return "(empty — no concepts recorded yet; name each quiz-worthy item's concept fresh)";
  const by = (s: ConceptState) => cs.filter((c) => c.state === s).map((c) => c.name);
  const topics = ["prompting", "models", "agents", "tooling", "research", "industry"];
  const thin = topics.filter((t) => !cs.some((c) => c.topic === t && c.state === "verified"));
  return [
    `Existing concept names — reuse the exact name when an item teaches the same idea: ${cs.map((c) => c.name).join("; ")}`,
    `Proven (answered correctly, not missed since) — no primer needed for these: ${by("verified").join("; ") || "none yet"}`,
    `Missed on a quiz — give an item touching these a primer: ${by("missed").join("; ") || "none"}`,
    `Topics with nothing proven yet — a genuine shift here outranks a marginal item in a well-covered topic: ${thin.join(", ") || "none"}`,
  ].join("\n");
}

/** For the weekly quiz writer: the review pool beyond this week's items. */
export async function quizReviewPool(excludeItemIds: string[]): Promise<{ section: string; itemIds: string[] }> {
  const cs = (await getConcepts()).filter((c) => c.state === "missed" || c.state === "acted" || c.due);
  const exclude = new Set(excludeItemIds);
  const lines: string[] = [];
  const itemIds: string[] = [];
  for (const c of cs.slice(0, 8)) {
    const item = c.items.find((i) => !exclude.has(i.id)) ?? c.items[0];
    if (!item) continue;
    const why =
      c.state === "missed" ? "missed last time" : c.state === "acted" ? "acted on, never checked" : "due for review";
    lines.push(`- concept "${c.name}" (${why}) — quiz item id: ${item.id} — "${item.headline}"`);
    if (!exclude.has(item.id)) itemIds.push(item.id);
  }
  return {
    section: lines.length
      ? `## Skills map — concepts to check (spaced review)\n\nWeight the five questions toward these when they fit: up to two questions may come from this list even though the item is from an earlier week (use the listed item id). Prefer "missed" and "acted on, never checked" over "due for review". Ask about the concept, not the week it appeared.\n\n${lines.join("\n")}\n`
      : "",
    itemIds,
  };
}
