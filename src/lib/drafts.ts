import { createHash } from "node:crypto";
import { pool } from "./db";
import { DOC_FILES } from "./admin";

// Draft → preview → commit for pipeline_docs. A draft never touches the live
// doc; Commit writes git first (the record), then the live doc, so the two
// never drift. GITHUB_TOKEN: a fine-grained token, Contents read+write on
// this one repo.

const REPO = process.env.GITHUB_REPO ?? "Tiffany8/daily-delta";
const BRANCH = process.env.GITHUB_BRANCH ?? "main";
const md5 = (s: string) => createHash("md5").update(s).digest("hex");

export async function getDrafts(): Promise<Record<string, { markdown: string; updated_at: string }>> {
  const { rows } = await pool.query(`select key, markdown, updated_at::text from doc_drafts`);
  return Object.fromEntries(rows.map((r: any) => [r.key, { markdown: r.markdown, updated_at: r.updated_at }]));
}

export async function saveDraft(key: string, markdown: string) {
  if (!(key in DOC_FILES)) throw new Error("unknown doc");
  const { rows } = await pool.query(`select markdown from pipeline_docs where key = $1`, [key]);
  const live: string = rows[0]?.markdown ?? "";
  if (markdown === live) {
    // editing it back to the live text is the same as no draft
    await pool.query(`delete from doc_drafts where key = $1`, [key]);
    return;
  }
  await pool.query(
    `insert into doc_drafts (key, markdown, base_md5) values ($1, $2, $3)
     on conflict (key) do update set markdown = excluded.markdown, updated_at = now()`,
    [key, markdown, md5(live)]
  );
}

export async function discardDraft(key: string) {
  await pool.query(`delete from doc_drafts where key = $1`, [key]);
}

export function canCommit(): boolean {
  return !!process.env.GITHUB_TOKEN;
}

async function gh(path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${body?.message ?? "request failed"}`);
  return body;
}

/** Commit one draft: git first, then live. Returns the commit URL. */
export async function commitDraft(key: string, message: string): Promise<string> {
  if (!canCommit()) throw new Error("GITHUB_TOKEN isn't set");
  const path = DOC_FILES[key];
  if (!path) throw new Error("unknown doc");
  const { rows } = await pool.query(`select markdown, base_md5 from doc_drafts where key = $1`, [key]);
  if (!rows[0]) throw new Error("no draft to commit");
  const { markdown, base_md5 } = rows[0];

  const current = await gh(`/contents/${path}?ref=${BRANCH}`);
  const repoText = Buffer.from(current.content ?? "", "base64").toString("utf8");
  // the draft was written against the live doc, which matched the repo; if the
  // repo has moved since, committing would silently undo someone else's change
  if (md5(repoText) !== base_md5) {
    throw new Error(`${path} changed in the repo since this draft began — discard the draft and start again from the current text`);
  }
  const res = await gh(`/contents/${path}`, {
    method: "PUT",
    body: JSON.stringify({
      message,
      content: Buffer.from(markdown, "utf8").toString("base64"),
      sha: current.sha,
      branch: BRANCH,
    }),
  });
  await pool.query(`update pipeline_docs set markdown = $2, updated_at = now() where key = $1`, [key, markdown]);
  await pool.query(`delete from doc_drafts where key = $1`, [key]);
  return res?.commit?.html_url ?? "";
}

export async function startPreview(kind: "daily" | "weekly"): Promise<string> {
  const drafts = Object.fromEntries(Object.entries(await getDrafts()).map(([k, v]) => [k, v.markdown]));
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const { rows } = await pool.query(
    `insert into previews (kind, date, drafts) values ($1, $2, $3) returning id`,
    [kind, date, JSON.stringify(drafts)]
  );
  return rows[0].id;
}

export async function getPreview(id: string) {
  const { rows } = await pool.query(
    `select id, kind, date::text as date, status, drafts, digest, cost_usd::float as cost, notes, error,
            started_at, finished_at from previews where id = $1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function recentPreviews(limit = 5) {
  const { rows } = await pool.query(
    `select id, kind, status, started_at, (select array_agg(k) from jsonb_object_keys(drafts) k) as keys
     from previews order by started_at desc limit $1`,
    [limit]
  );
  return rows;
}
