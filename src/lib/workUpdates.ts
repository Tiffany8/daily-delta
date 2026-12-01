import { pool } from "./db";

// Work updates: dated notes about what she's working on, logged through the
// MCP server, read by the select stage beside PROFILE.md. Her decision
// (2026-12-01): they steer selection and may be quoted conditionally ("you
// mentioned…"), never asserted as fact; three weeks and they fade. A note
// worth keeping belongs in PROFILE.md, which stays the only trusted source.

const MAX_ACTIVE = 10;

export interface WorkUpdate {
  id: string;
  created_at: string;
  text: string;
  context: string | null;
  expires_on: string;
}

export async function addWorkUpdate(text: string, context?: string): Promise<WorkUpdate> {
  const { rows } = await pool.query(
    `insert into work_updates (text, context) values ($1, $2)
     returning id, created_at::text, text, context, expires_on::text`,
    [text.trim(), context?.trim() || null]
  );
  return rows[0];
}

/** Unexpired notes, newest first, capped: the same set the morning run sees. */
export async function activeWorkUpdates(): Promise<WorkUpdate[]> {
  const { rows } = await pool.query(
    `select id, created_at::text, text, context, expires_on::text from work_updates
     where expires_on >= current_date order by created_at desc limit $1`,
    [MAX_ACTIVE]
  );
  return rows;
}

export async function removeWorkUpdate(id: string): Promise<boolean> {
  const { rowCount } = await pool.query(`delete from work_updates where id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}

/** The select stage's section. Never throws: a missing table or a failed read
 *  costs this section, never the morning edition. */
export async function workUpdatesSection(today: string): Promise<string> {
  let notes: WorkUpdate[];
  try {
    notes = await activeWorkUpdates();
  } catch (e) {
    console.warn("work updates unavailable; running without them:", e);
    return "";
  }
  if (!notes.length) return "";
  const lines = notes.map((n) => {
    const day = n.created_at.slice(0, 10);
    const ago = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
    return `- ${day} (${ago <= 0 ? "today" : `${ago} day${ago === 1 ? "" : "s"} ago`})${n.context ? ` [${n.context}]` : ""}: ${n.text}`;
  });
  return `## Work updates (her own dated notes; they fade after three weeks)

These steer selection and relevance. They are NOT PROFILE.md: never state one as a fact about her work. When an item genuinely bears on one, why_it_matters may refer to it conditionally ("you mentioned moving retrieval to a vector store; if that's underway, …"). Weigh recent notes over older ones. If nothing in today's candidates bears on them, ignore them; don't force a connection or pick a weaker item to make one.

${lines.join("\n")}
`;
}
