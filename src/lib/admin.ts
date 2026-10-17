import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pool } from "./db";

// /admin data (BUILD step 8, PRD §9.1): runs, reliability, pipeline_docs.

export const DOC_FILES: Record<string, string> = {
  prompt: "prompts/PIPELINE_PROMPT.md",
  sources: "prompts/SOURCES.md",
  profile: "prompts/PROFILE.md",
  prd: "PRD.md",
};

const md5 = (s: string) => createHash("md5").update(s).digest("hex");

export function repoDoc(key: string): string | null {
  try {
    return readFileSync(join(process.cwd(), DOC_FILES[key]), "utf8");
  } catch {
    return null;
  }
}

export async function getDocs() {
  const { rows } = await pool.query(
    `select key, markdown, updated_at::text from pipeline_docs order by array_position(array['prompt','sources','profile','prd'], key)`
  );
  return rows.map((r: any) => {
    const repo = repoDoc(r.key);
    return {
      key: r.key as string,
      markdown: r.markdown as string,
      updated_at: r.updated_at as string,
      // the table is what the pipeline reads; git is the record. Drift between
      // them is allowed (that's the point of editing here) but must be visible.
      matchesRepo: repo == null ? null : md5(repo) === md5(r.markdown),
    };
  });
}

export async function saveDoc(key: string, markdown: string) {
  if (!(key in DOC_FILES)) throw new Error("unknown doc");
  await pool.query(`update pipeline_docs set markdown = $2, updated_at = now() where key = $1`, [key, markdown]);
}

export async function getRuns(limit = 30) {
  const { rows } = await pool.query(
    `select r.id, r.kind, r.status, r.started_at, r.finished_at, r.cost_usd::float as cost,
            extract(epoch from (r.finished_at - r.started_at))::int as secs,
            r.models, r.sources_bad, r.error, r.notes, d.id as digest_id
     from runs r left join digests d on d.run_id = r.id
     order by r.started_at desc limit $1`,
    [limit]
  );
  return rows;
}

/** Scheduled-run reliability over the last N days — the product requirement. */
export async function getReliability(days = 14) {
  const { rows } = await pool.query(
    `select kind,
            count(*) filter (where status in ('ok','quiet')) as ok,
            count(*) filter (where status = 'failed') as failed,
            round(avg(cost_usd)::numeric, 2)::float as avg_cost,
            round(avg(extract(epoch from (finished_at - started_at)))::numeric)::int as avg_secs
     from runs where started_at > now() - ($1 || ' days')::interval and status <> 'running'
     group by kind order by kind`,
    [String(days)]
  );
  return rows;
}
