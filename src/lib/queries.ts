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
