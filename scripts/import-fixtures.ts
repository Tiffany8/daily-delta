// Import the v1 editions in fixtures/digests/ (PRD §10 step 1, §12).
//
// The fixtures are the schema of record, so they are stored VERBATIM in
// digests.data — nothing is coerced. validateDigest runs on each one and the
// failures are reported; that report is the point of the kill point in §10.
//
//   npm run validate        validate only, touch nothing
//   npm run import          validate, report, and write to $DATABASE_URL
//
// Exit code: 0 clean, 2 if any edition had validation errors (import still
// completes — the report says what to fix).

import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDigest } from "../src/lib/validate";
import type { DigestKind } from "../src/lib/digest";

const dryRun = process.argv.includes("--dry-run");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixturesDir = join(root, "fixtures", "digests");

interface Edition {
  file: string;
  id: string;
  idDerived: boolean;
  kind: DigestKind;
  date: string;
  data: any;
  errors: string[];
  warnings: string[];
}

const editions: Edition[] = [];

for (const file of readdirSync(fixturesDir).filter((f) => f.endsWith(".json")).sort()) {
  const data = JSON.parse(readFileSync(join(fixturesDir, file), "utf8"));
  // kind and date come from the data, falling back to the filename
  // (2026-09-15 has no usable id: `id` is absent and `edition` holds "daily").
  const m = file.match(/^(\d{4}-\d{2}-\d{2})-(daily|weekly)\.json$/);
  const kind: DigestKind = data.type === "weekly" || m?.[2] === "weekly" ? "weekly" : "daily";
  const date: string = typeof data.date === "string" ? data.date : m?.[1] ?? "";
  const id: string = typeof data.id === "string" && data.id ? data.id : `${date}-${kind}`;
  const { errors, warnings } = validateDigest(data, kind);
  editions.push({ file, id, idDerived: !(typeof data.id === "string" && data.id), kind, date, data, errors, warnings });
}

// --- report ---
let errorCount = 0;
for (const e of editions) {
  const status = e.errors.length ? "FAIL" : e.warnings.length ? "warn" : "ok";
  console.log(`\n${status.padEnd(4)} ${e.file}${e.idDerived ? `  (no id in file — derived "${e.id}")` : ""}`);
  for (const msg of e.errors) console.log(`     error: ${msg}`);
  for (const msg of e.warnings) console.log(`     warn:  ${msg}`);
  errorCount += e.errors.length;
}
console.log(
  `\n${editions.length} editions · ${editions.filter((e) => e.errors.length).length} with errors · ` +
    `${editions.reduce((n, e) => n + e.warnings.length, 0)} warnings total`
);

if (dryRun) {
  console.log("(dry run — nothing written)");
  process.exit(errorCount ? 2 : 0);
}

// --- import ---
async function runImport() {
const { pool } = await import("../src/lib/db");

const client = await pool.connect();
try {
  await client.query("begin");

  for (const e of editions) {
    await client.query(
      `insert into digests (id, kind, date, data, published_at)
       values ($1, $2, $3, $4, $3::date + time '10:30' at time zone 'utc')
       on conflict (id) do update set kind = excluded.kind, date = excluded.date, data = excluded.data`,
      [e.id, e.kind, e.date, e.data]
    );
  }

  // item_state: one row per item id. Editions are processed in date order, so
  // the first appearance sets first_seen and expiry; later carries raise
  // carry_count. Mastery starts fresh ('unseen') — v1's state was in
  // localStorage and is not recoverable (PRD §12).
  const digestIds = new Set(editions.map((e) => e.id));
  let orphanFirstSeen = 0;
  for (const e of editions) {
    for (const it of e.data.items ?? []) {
      if (typeof it?.id !== "string" || !it.id) continue;
      let firstSeen = typeof it.first_seen === "string" ? it.first_seen : e.id;
      if (!digestIds.has(firstSeen)) {
        orphanFirstSeen++;
        firstSeen = e.id; // keep the FK honest; the verbatim JSON still has the original
      }
      await client.query(
        `insert into item_state (item_id, first_seen, carry_count, expires_on)
         values ($1, $2, $3, $4::date + 60)
         on conflict (item_id) do update
           set carry_count = greatest(item_state.carry_count, excluded.carry_count),
               updated_at = now()`,
        [it.id, firstSeen, it.carry_count ?? 0, e.date]
      );
    }
  }

  await client.query("commit");

  const counts = await client.query(
    `select (select count(*) from digests) as digests, (select count(*) from item_state) as items`
  );
  console.log(`imported: ${counts.rows[0].digests} digests, ${counts.rows[0].items} item_state rows`);
  if (orphanFirstSeen)
    console.log(`note: ${orphanFirstSeen} item(s) had a first_seen outside the imported set; FK pointed at the importing edition instead`);
} catch (e) {
  await client.query("rollback");
  throw e;
} finally {
  client.release();
  await pool.end();
}
}

runImport().then(() => process.exit(errorCount ? 2 : 0));
