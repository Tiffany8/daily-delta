import { pool } from "./db";
import type { Digest } from "./digest";

export interface EditionRow {
  id: string;
  kind: "daily" | "weekly";
  date: string;
  data: Digest;
  number: number; // rank by date among all editions — the "No. 014" in the masthead
}

const NUMBERED = `
  select id, kind, date::text as date, data,
         row_number() over (order by date, id)::int as number
  from digests
`;

export async function getLatestDaily(): Promise<EditionRow | null> {
  const { rows } = await pool.query(
    `with n as (${NUMBERED}) select * from n where kind = 'daily' order by date desc limit 1`
  );
  return rows[0] ?? null;
}

export async function getLatestWeekly(): Promise<EditionRow | null> {
  const { rows } = await pool.query(
    `with n as (${NUMBERED}) select * from n where kind = 'weekly' order by date desc limit 1`
  );
  return rows[0] ?? null;
}

export interface ArchiveRow {
  item_id: string;
  headline: string;
  tag: string;
  edition_id: string;
  date: string; // the edition's date — the row's metadata (§8.1)
  kept: boolean;
}

// Every item that hasn't expired or been removed, newest first (PRD §9.1).
// The item's rendered fields come out of its first_seen edition's JSON —
// item_state carries state, never a copy of the content.
export async function getArchiveItems(): Promise<ArchiveRow[]> {
  const { rows } = await pool.query(`
    select s.item_id,
           it.item->>'headline' as headline,
           it.item->>'tag'      as tag,
           d.id                 as edition_id,
           d.date::text         as date,
           s.kept
    from item_state s
    join digests d on d.id = s.first_seen
    cross join lateral (
      select i as item from jsonb_array_elements(d.data->'items') i
      where i->>'id' = s.item_id
      limit 1
    ) it
    where not s.removed
      and (s.kept or s.expires_on is null or s.expires_on >= current_date)
    order by d.date desc, s.item_id
  `);
  return rows;
}

export async function getEdition(id: string): Promise<EditionRow | null> {
  const { rows } = await pool.query(`with n as (${NUMBERED}) select * from n where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function getAdjacent(
  date: string,
  id: string
): Promise<{ prev: { id: string; date: string } | null; next: { id: string; date: string } | null }> {
  const { rows: prevRows } = await pool.query(
    `select id, date::text as date from digests where (date, id) < ($1::date, $2) order by date desc, id desc limit 1`,
    [date, id]
  );
  const { rows: nextRows } = await pool.query(
    `select id, date::text as date from digests where (date, id) > ($1::date, $2) order by date asc, id asc limit 1`,
    [date, id]
  );
  return { prev: prevRows[0] ?? null, next: nextRows[0] ?? null };
}

export interface KeptRow {
  item_id: string;
  headline: string;
  tag: string;
  edition_id: string;
  date: string;
  kept_note: string | null;
}

// The Kept shelf (PRD §8.1): kept items, most recently kept first.
export async function getKeptItems(): Promise<KeptRow[]> {
  const { rows } = await pool.query(`
    select s.item_id,
           it.item->>'headline' as headline,
           it.item->>'tag'      as tag,
           d.id                 as edition_id,
           d.date::text         as date,
           s.kept_note
    from item_state s
    join digests d on d.id = s.first_seen
    cross join lateral (
      select i as item from jsonb_array_elements(d.data->'items') i
      where i->>'id' = s.item_id
      limit 1
    ) it
    where s.kept and not s.removed
    order by s.kept_at desc nulls last, d.date desc
  `);
  return rows;
}

/** One item's content from the edition it first appeared in — the source
 *  material a short-answer grade is checked against. */
export async function getItemContent(itemId: string): Promise<Record<string, any> | null> {
  const { rows } = await pool.query(
    `select it.item from item_state s
     join digests d on d.id = s.first_seen
     cross join lateral (
       select i as item from jsonb_array_elements(d.data->'items') i
       where i->>'id' = s.item_id limit 1
     ) it
     where s.item_id = $1`,
    [itemId]
  );
  return rows[0]?.item ?? null;
}
