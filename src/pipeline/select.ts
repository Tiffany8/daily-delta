// select + write — the one strong-model call (PRD §7). It receives every
// candidate, the recent digests, the thumbs, and the rule set from
// pipeline_docs, and returns the digest JSON. validateDigest() failures are
// fed back with the error text for up to two retries (PRD §6.1).

import { pool } from "../lib/db";
import { validateDigest } from "../lib/validate";
import type { Digest, DigestKind } from "../lib/digest";
import { callModel, parseJson, SELECT_MODEL } from "./model";
import { SOURCES } from "./sources";
import type { SourceResult } from "./extract";

export interface Selection {
  digest: Digest;
  attempts: number;
  costUsd: number;
  warnings: string[];
}

async function loadDocs(): Promise<Record<string, string>> {
  const { rows } = await pool.query(`select key, markdown from pipeline_docs`);
  const docs = Object.fromEntries(rows.map((r: any) => [r.key, r.markdown]));
  for (const key of ["prompt", "sources", "profile"]) {
    if (!docs[key])
      throw new Error(`pipeline_docs is missing "${key}" — run \`npm run seed:docs\` once against this database`);
  }
  return docs;
}

// The last 8 editions, compacted: enough to prevent repeats without shipping
// megabytes of thumbnails back through the prompt.
async function recentDigests(): Promise<string> {
  const { rows } = await pool.query(
    `select id, data from digests order by date desc, id desc limit 8`
  );
  const compact = rows.map((r: any) => ({
    id: r.id,
    items: (r.data.items ?? []).map((it: any) => ({
      id: it.id,
      headline: it.headline,
      tag: it.tag,
      topic: it.topic,
      carry_count: it.carry_count ?? 0,
      sources: (it.sources ?? []).map((s: any) => s.url),
    })),
    shipped: (r.data.shipped ?? []).map((s: any) => s.line),
    held: (r.data.held ?? []).map((h: any) => h.id),
    run_log: r.data.run_log ?? null,
  }));
  return JSON.stringify(compact, null, 1);
}

async function thumbs(): Promise<string> {
  const { rows } = await pool.query(`
    select s.item_id, s.thumb_reason, s.thumbed_at::date::text as on_date,
           it.item->>'headline' as headline, it.item->>'tag' as tag, it.item->>'topic' as topic
    from item_state s
    join digests d on d.id = s.first_seen
    cross join lateral (
      select i as item from jsonb_array_elements(d.data->'items') i
      where i->>'id' = s.item_id limit 1
    ) it
    where s.thumbed
    order by s.thumbed_at desc
    limit 40
  `);
  return rows.length ? JSON.stringify(rows, null, 1) : "(none yet)";
}

function candidateBundle(results: SourceResult[]): string {
  const parts: string[] = [];
  for (const r of results) {
    const src = SOURCES.find((s) => s.id === r.id);
    if (!src) continue;
    const header = `### ${src.name} [${r.id}] — tier ${src.tier}, ${src.class}`;
    if (r.status !== 200) {
      parts.push(`${header}\n(fetch failed: ${r.status})`);
      continue;
    }
    if (r.rawText) parts.push(`${header}\n${r.rawText}`);
    else if (r.candidates.length)
      parts.push(
        `${header}\n` +
          r.candidates
            .map((c) => `- ${c.date || "undated"} | ${c.kind} | ${c.title} | ${c.url}\n  ${c.facts}`)
            .join("\n")
      );
    else parts.push(`${header}\n(nothing in the window)`);
  }
  return parts.join("\n\n");
}

// Every URL the model may cite must have appeared in the fetched material
// (PRD §4.3). Normalize just enough to not punish a trailing slash.
function normalizeUrl(u: string): string {
  return u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[\/.,)]+$/, "").toLowerCase();
}

function urlsIn(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>()\]]+/g)) found.add(normalizeUrl(m[0]));
  return found;
}

function groundingErrors(digest: any, corpus: Set<string>): string[] {
  const errors: string[] = [];
  const check = (url: unknown, where: string) => {
    if (typeof url !== "string" || !url) return;
    if (!corpus.has(normalizeUrl(url)))
      errors.push(`${where}: URL was not in the fetched material — never invent or reconstruct URLs: ${url}`);
  };
  for (const [i, it] of (digest.items ?? []).entries()) {
    for (const [j, s] of (it?.sources ?? []).entries()) check(s?.url, `items[${i}].sources[${j}]`);
    if (it?.action?.kind === "read") check(it.action.url, `items[${i}].action.url`);
    if (it?.media?.url) check(it.media.url, `items[${i}].media.url`);
  }
  for (const [i, s] of (digest.shipped ?? []).entries())
    for (const [j, src] of (s?.sources ?? []).entries()) check(src?.url, `shipped[${i}].sources[${j}]`);
  return errors;
}

async function usedItemIds(): Promise<Set<string>> {
  const { rows } = await pool.query(`select item_id from item_state`);
  return new Set(rows.map((r: any) => r.item_id));
}

export async function selectAndWrite(opts: {
  kind: DigestKind;
  date: string; // YYYY-MM-DD, America/New_York
  results: SourceResult[];
  carriedIds: string[];
}): Promise<Selection> {
  const [docs, recent, thumbsJson, existingIds] = await Promise.all([
    loadDocs(),
    recentDigests(),
    thumbs(),
    usedItemIds(),
  ]);
  const bundle = candidateBundle(opts.results);
  const corpus = urlsIn(
    opts.results.map((r) => (r.rawText ?? "") + JSON.stringify(r.candidates)).join("\n")
  );
  const digestId = `${opts.date}-${opts.kind}`;

  const system = `${docs.prompt}

---

# SOURCES.md (the source list and selection filter)

${docs.sources}

---

# PROFILE.md (the only facts about her work you may assert)

${docs.profile}`;

  const userMsg = `Today is ${opts.date}. This is a **${opts.kind}** run. The digest id is "${digestId}".

Return ONE JSON object matching the schema in the prompt — no prose, no code fences.

Mechanical requirements (the validator enforces these):
- "id": "${digestId}", "type": "${opts.kind}", "date": "${opts.date}".
- New items only — do not include carried items; the pipeline appends them itself.${
    opts.carriedIds.length
      ? `\n- These item ids are already carrying forward today; do not re-select their stories as new items: ${opts.carriedIds.join(", ")}`
      : ""
  }
- On every item: "first_seen": "${digestId}", "carry_count": 0, "mastery": "unseen", "diagram": null.
- Item ids are kebab-case, stable, and must be NEW — never reuse an id from a previous edition. Already used: pick different ids than these if covering a related story: ${
    [...existingIds].slice(0, 200).join(", ") || "(none)"
  }.
- Every URL you cite must be copied verbatim from the candidate bundle below.
- Every sources[] entry needs "date" (YYYY-MM-DD) — copy the candidate's date. Never invent one; if a candidate shows no date, cite a dated source for the same story or pick a different candidate.
- "run_log": one line per the prompt's run_log section, including which item (if any) was the unsignalled exploration pick.${
    opts.kind === "daily" ? `\n- "diagram": null, "quiz": null, "task": null — daily.` : ""
  }

## The last 8 editions (do not repeat these stories)

${recent}

## Thumbs (ranking signal only — never exclusionary)

${thumbsJson}

## Candidate bundle

${bundle}`;

  const messages: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: userMsg }];
  let costUsd = 0;
  let lastErrors: string[] = [];

  // up to two retries with the error text in the prompt (PRD §6.1)
  for (let attempt = 1; attempt <= 3; attempt++) {
    const call = await callModel({ model: SELECT_MODEL, system, messages, maxOutputTokens: 16_000 });
    costUsd += call.costUsd;

    let digest: any;
    let errors: string[] = [];
    let warnings: string[] = [];
    try {
      digest = parseJson(call.text);
      const v = validateDigest(digest, opts.kind);
      errors = [...v.errors, ...groundingErrors(digest, corpus)];
      warnings = v.warnings;
      const dupes = (digest.items ?? [])
        .map((it: any) => it?.id)
        .filter((id: any) => typeof id === "string" && existingIds.has(id));
      if (dupes.length)
        errors.push(
          `item id(s) already used by a previous edition: ${dupes.join(", ")} — if this is the same story it's a repeat (drop it); if it's new coverage, use a fresh id`
        );
    } catch (e) {
      errors = [`reply was not parseable JSON: ${String(e).slice(0, 200)}`];
    }

    if (errors.length === 0) {
      return { digest: digest as Digest, attempts: attempt, costUsd, warnings };
    }
    lastErrors = errors;
    messages.push({ role: "assistant", content: call.text });
    messages.push({
      role: "user",
      content: `validateDigest() rejected that. Fix every error and return the corrected, complete JSON object (no prose):\n\n${errors
        .map((e) => `- ${e}`)
        .join("\n")}`,
    });
  }

  throw new Error(`select+write failed validation after 3 attempts:\n${lastErrors.join("\n")}`);
}
