// persist — insert the digest, upsert item_state for new items, bump the
// carried items, close out the runs row (PRD §7). Re-running a day replaces
// that day's edition on purpose: a manual re-run is a correction, not a fork.

import { pool } from "../lib/db";
import type { Digest } from "../lib/digest";
import { linkConcept } from "../lib/skills";

export async function startRun(kind: string): Promise<string> {
  const { rows } = await pool.query(`insert into runs (kind) values ($1) returning id`, [kind]);
  return rows[0].id;
}

export async function persistDigest(opts: {
  runId: string;
  digest: Digest;
  carriedIds: string[];
}): Promise<void> {
  const { digest } = opts;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into digests (id, kind, date, data, run_id)
       values ($1, $2, $3, $4, $5)
       on conflict (id) do update set data = excluded.data, run_id = excluded.run_id, published_at = now()`,
      [digest.id, digest.type, digest.date, digest, opts.runId]
    );
    for (const it of digest.items) {
      if ((it.carry_count ?? 0) > 0) continue; // carried — state row already exists
      await client.query(
        `insert into item_state (item_id, first_seen, expires_on)
         values ($1, $2, $3::date + 60)
         on conflict (item_id) do nothing`,
        [it.id, digest.id, digest.date]
      );
      // skills map: the concept this item teaches (quiz-worthy items only)
      if (it.quiz_worthy && typeof it.concept === "string" && it.concept.trim())
        await linkConcept(client, it.id, it.concept, it.topic ?? null);
    }
    if (opts.carriedIds.length) {
      await client.query(
        `update item_state set carry_count = carry_count + 1, updated_at = now()
         where item_id = any($1::text[])`,
        [opts.carriedIds]
      );
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

/** Patch 2: primer/diagram rate for the run notes — after two weeks this says
 *  whether they appear at a sensible rate or the model is still skipping them.
 *  New items only, so the number reads as "what this run's model produced". */
export function contentCounts(digest: Digest): string {
  const fresh = digest.items.filter((i) => (i.carry_count ?? 0) === 0);
  const diagrams = fresh.filter((i) => i.diagram).length + (digest.diagram ? 1 : 0);
  return `primers: ${fresh.filter((i) => i.primer).length}, diagrams: ${diagrams}`;
}

export async function closeRun(opts: {
  runId: string;
  status: "ok" | "failed" | "quiet";
  costUsd: number;
  models: Record<string, string>;
  sourcesOk: string[];
  sourcesBad: string[];
  error?: string;
  notes?: string;
}): Promise<void> {
  await pool.query(
    `update runs set finished_at = now(), status = $2, cost_usd = $3, models = $4,
       sources_ok = $5, sources_bad = $6, error = $7, notes = $8
     where id = $1`,
    [
      opts.runId,
      opts.status,
      opts.costUsd,
      JSON.stringify(opts.models),
      opts.sourcesOk,
      opts.sourcesBad,
      opts.error ?? null,
      opts.notes ?? null,
    ]
  );
}

/** Mark any still-open run of this kind failed — the onFailure backstop. */
export async function failOpenRuns(kind: string, error: string): Promise<void> {
  await pool.query(
    `update runs set finished_at = now(), status = 'failed', error = $2
     where kind = $1 and status = 'running'`,
    [kind, error.slice(0, 2000)]
  );
}
