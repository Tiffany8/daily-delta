// Run the pipeline directly, without Inngest — the same stage functions the
// Inngest function calls, in the same order. Two uses:
//   npm run pipeline -- --dry-run     full run, prints the digest, writes nothing
//   npm run pipeline                  a real run against $DATABASE_URL
// The durable path (and the one she triggers for the step-3 sign-off runs) is
// the Inngest dashboard; this exists for local verification and as a fallback.

import "./env";
import { SOURCES } from "../src/pipeline/sources";
import { fetchAndExtract, type SourceResult } from "../src/pipeline/extract";
import { selectAndWrite } from "../src/pipeline/select";
import { computeCarry } from "../src/pipeline/carry";
import { sourceHealthNote } from "../src/pipeline/health";
import { enrichThumbnails } from "../src/pipeline/enrich";
import { startRun, persistDigest, closeRun, contentCounts } from "../src/pipeline/persist";
import { validateDigest } from "../src/lib/validate";
import { notifyEdition } from "../src/lib/push";
import { formatRunLog } from "../src/lib/runlog";
import { EXTRACT_MODEL, SELECT_MODEL } from "../src/pipeline/model";
import type { Digest, DigestKind, Item } from "../src/lib/digest";

const dryRun = process.argv.includes("--dry-run");
const kind: DigestKind = process.argv.includes("--weekly") ? "weekly" : "daily";
const dateArg = process.argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const date = dateArg ?? new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

async function main() {
  const { pool } = await import("../src/lib/db");
  const digestId = `${date}-${kind}`;
  console.log(`# ${digestId}${dryRun ? " (dry run)" : ""}\n`);

  const runId = dryRun ? "" : await startRun(kind);

  // fetch + extract, 6 at a time
  const results: SourceResult[] = [];
  const queue = [...SOURCES];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let src = queue.shift(); src; src = queue.shift()) {
        const r = await fetchAndExtract(src);
        results.push(r);
        const n = r.rawText ? "structured" : `${r.candidates.length} candidates`;
        console.log(`  ${r.status === 200 ? "ok " : "BAD"} ${src.id}: ${r.status === 200 ? n : r.status}`);
      }
    })
  );
  results.sort((a, b) => SOURCES.findIndex((s) => s.id === a.id) - SOURCES.findIndex((s) => s.id === b.id));

  const sourcesOk = results.filter((r) => r.status === 200).map((r) => r.id);
  const sourcesBad = results
    .filter((r) => r.status !== 200 && r.status !== "skipped")
    .map((r) => `${r.id}:${r.status}`);
  console.log(`\nsources: ${sourcesOk.length} ok, ${sourcesBad.length} bad${sourcesBad.length ? ` (${sourcesBad.join(", ")})` : ""}\n`);

  const carriedPreview: Item[] = kind === "daily" ? await computeCarry([]) : [];
  if (carriedPreview.length) console.log(`carrying: ${carriedPreview.map((i) => `${i.id} (#${i.carry_count})`).join(", ")}\n`);

  console.log(`select+write on ${SELECT_MODEL}…`);
  const selection = await selectAndWrite({ kind, date, results, carriedIds: carriedPreview.map((i) => i.id) });

  const newIds = new Set(selection.digest.items.map((i) => i.id));
  const carried = carriedPreview.filter((i) => !newIds.has(i.id));
  const healthNote = await sourceHealthNote(sourcesBad);
  if (healthNote) console.log(`source health: ${healthNote}\n`);
  let digest: Digest = {
    ...selection.digest,
    id: digestId,
    items: [...selection.digest.items, ...carried],
    footer_note: [selection.digest.footer_note, healthNote].filter(Boolean).join(" ") || null,
  };

  const finalCheck = validateDigest(digest, kind);
  if (finalCheck.errors.length) throw new Error(`assembled digest failed validation: ${finalCheck.errors.join("; ")}`);

  digest = await enrichThumbnails(digest);
  const costUsd = results.reduce((n, r) => n + r.costUsd, 0) + selection.costUsd;

  console.log(`attempts: ${selection.attempts} · cost: $${costUsd.toFixed(4)} (extract ${EXTRACT_MODEL}, select ${SELECT_MODEL})`);
  if (selection.warnings.length) console.log(`warnings: ${selection.warnings.join(" | ")}`);
  console.log(`${formatRunLog(digest.run_log) || "run_log: (none)"}\n`);

  if (dryRun) {
    // thumbs are data URIs — elide for readability
    const printable = JSON.parse(JSON.stringify(digest));
    for (const it of printable.items ?? []) if (it.media?.thumb) it.media.thumb = `(data uri, ${it.media.thumb.length} chars)`;
    console.log(JSON.stringify(printable, null, 2));
    console.log("\n(dry run — nothing written)");
  } else {
    await persistDigest({ runId, digest, carriedIds: carried.map((i) => i.id) });
    const pushNote = await notifyEdition({
      kind,
      headline: digest.items.find((i) => (i.carry_count ?? 0) === 0)?.headline ?? null,
      more: Math.max(0, digest.items.filter((i) => (i.carry_count ?? 0) === 0).length - 1),
          // tapping it opens that edition at that item, not wherever she last was
          url: `/d/${digest.id}#${digest.items.find((i) => (i.carry_count ?? 0) === 0)?.id ?? ""}`,
    });
    await closeRun({
      runId,
      status: selection.digest.items.length === 0 ? "quiet" : "ok",
      costUsd: Number(costUsd.toFixed(4)),
      models: { extract: EXTRACT_MODEL, select: SELECT_MODEL },
      sourcesOk,
      sourcesBad,
      notes: `manual run via scripts/run-pipeline.ts\nselect attempts: ${selection.attempts}\n${contentCounts(digest)}\n${selection.thumbsNote ?? ""}\n${pushNote}${digest.run_log ? `\n${formatRunLog(digest.run_log)}` : ""}`,
    });
    console.log(`persisted ${digestId} (${digest.items.length} items, ${(digest.shipped ?? []).length} shipped)`);
  }
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
