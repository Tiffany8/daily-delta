// Used by scripts/provision.sh after `supabase projects create`.
//
// Finds the project's pooled connection string (the pooler cluster prefix —
// aws-0 vs aws-1 — isn't derivable from the CLI, so we probe both), waits for
// the fresh database to accept connections, applies the migration if the
// schema isn't there yet, and prints the working DATABASE_URL on stdout.
// Everything else goes to stderr so the caller can capture the URL alone.

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { SUPABASE_REF: ref, SUPABASE_DB_PASSWORD: pw, SUPABASE_REGION: region } = process.env;
if (!ref || !pw || !region) {
  console.error("need SUPABASE_REF, SUPABASE_DB_PASSWORD, SUPABASE_REGION");
  process.exit(1);
}

const candidates = ["aws-1", "aws-0"].map(
  (c) =>
    `postgresql://postgres.${ref}:${encodeURIComponent(pw)}@${c}-${region}.pooler.supabase.com:6543/postgres?sslmode=require`
);

async function tryConnect(url) {
  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
  try {
    await client.connect();
    return client;
  } catch {
    await client.end().catch(() => {});
    return null;
  }
}

const deadline = Date.now() + 5 * 60 * 1000; // fresh projects take a minute or two
let client = null;
let url = null;
while (!client && Date.now() < deadline) {
  for (const cand of candidates) {
    client = await tryConnect(cand);
    if (client) {
      url = cand;
      break;
    }
  }
  if (!client) {
    console.error("  … database not up yet, retrying");
    await new Promise((r) => setTimeout(r, 6000));
  }
}
if (!client) {
  console.error("gave up waiting for the database after 5 minutes");
  process.exit(1);
}

const { rows } = await client.query("select to_regclass('public.digests') as t");
if (rows[0].t) {
  console.error("  schema already present — leaving it alone");
} else {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(join(root, "supabase", "migrations", "20260919000000_init.sql"), "utf8");
  await client.query(sql);
  console.error("  migration applied");
}
await client.end();

console.log(url);
