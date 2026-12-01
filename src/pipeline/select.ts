// select + write — the one strong-model call (PRD §7). It receives every
// candidate, the recent digests, the thumbs, and the rule set from
// pipeline_docs, and returns the digest JSON. validateDigest() failures are
// fed back with the error text for up to two retries (PRD §6.1).

import { RUN_LOG_SPEC, runLogWarnings, standingIssues } from "../lib/runlog";
import { quizReviewPool, selectSkillsSection } from "../lib/skills";
import { workUpdatesSection } from "../lib/workUpdates";
import { pool } from "../lib/db";
import { validateDigest } from "../lib/validate";
import type { Digest, DigestKind } from "../lib/digest";
import { callModel, parseJson, SELECT_MODEL } from "./model";
import { quizShapeErrors, placeMcAnswers } from "./quiz";
import { SOURCES } from "./sources";
import type { SourceResult } from "./extract";

export interface Selection {
  digest: Digest;
  attempts: number;
  costUsd: number;
  warnings: string[];
  thumbsNote?: string; // §8.0b — whether thumbs were given or withheld this run
}

/** `override` = a preview run's drafts (/admin): those keys replace the live
 *  docs for this run only. Scheduled runs never pass one. */
async function loadDocs(override?: Record<string, string>): Promise<Record<string, string>> {
  const { rows } = await pool.query(`select key, markdown from pipeline_docs`);
  const docs = { ...Object.fromEntries(rows.map((r: any) => [r.key, r.markdown])), ...(override ?? {}) };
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
    // only standing issues carry over — whole logs fed back made the model
    // re-litigate old declines and the log grew run over run
    standing_issues: standingIssues(r.data.run_log),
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
  for (const [i, h] of (digest.held ?? []).entries()) check(h?.url, `held[${i}].url`);
  return errors;
}

async function usedItemIds(): Promise<Set<string>> {
  const { rows } = await pool.query(`select item_id from item_state`);
  return new Set(rows.map((r: any) => r.item_id));
}

// The mechanical contract (PRD §6), inlined because the first live run proved
// the point: PIPELINE_PROMPT.md says "the schema in PRD §6" without containing
// it, and the select model invented its own field shapes three attempts
// running. Judgment lives in pipeline_docs; the schema is plumbing and lives
// here, next to the validator that enforces it.
const SCHEMA_SPEC = `## Exact output schema (v1.1 — every field name and shape matters)

{
  "id": "<date>-<kind>", "type": "daily|weekly", "date": "YYYY-MM-DD",
  "items": [ /* Item, see below */ ],
  "shipped": [ { "id": "kebab-id", "line": "one compact sentence", "action": null, "sources": [ { "name", "url", "date" } ] } ],
  "held":    [ { "id": "kebab-id", "note": "one line — what it is and why it can wait for Sunday", "url": "https://… (the source url, so Sunday can actually include it)" } ],
  "footer_note": null,
  ${RUN_LOG_SPEC},
  "diagram": null, "quiz": null, "task": null   // null in THIS reply for both kinds — the weekly's diagram/quiz/task are written by a second pass
}

// Item — all of these fields, exactly these names:
{
  "id": "kebab-case-slug",
  "tag": "shift|lesson|technique|debate|landscape",
  "headline": "under 12 words",
  "why_it_matters": "2-3 sentences: significance first, then what it touches for her",
  "topic": "prompting|models|agents|tooling|research|industry",
  "tier": 1,                        // 1 | 1.5 (curated video) | 2 — number, never rendered
  "convergence": 3,                 // number of distinct independent domains discussing it
  "primer": null,                   // or { "term": "...", "text": ["para", "para"] }
  "media": null,                    // or { "kind": "video", "url": "...", "thumb": "", "minutes": 12, "channel": "..." }
  "sources": [ { "name": "Source name", "url": "https://…", "date": "YYYY-MM-DD" } ],
  "action": { "kind": "none" },
  "diagram": null,                  // or, daily only: { "alt": "…", "caption": "…", "svg": "<svg viewBox=…>…</svg>" } on at most ONE item
  "quiz_worthy": false,
  "concept": null,                  // when quiz_worthy: the idea it teaches, 1–4 lowercase words ("prompt caching"); reuse an existing skills-map name when it's the same idea
  "first_seen": "<digest id>", "carry_count": 0, "mastery": "unseen"
}

// action — exactly one of these three shapes:
{ "kind": "none" }
{ "kind": "change", "target": "your repos", "steps": ["…"], "est_minutes": 10 }
{ "kind": "read", "url": "https://…", "est_minutes": 15, "highlights": ["3-5 bullets of substance"], "why_read_anyway": "what the original has that these can't" }

Sources are objects with name+url+date, never bare strings. Tier and convergence are numbers on every item. No extra fields, no renamed fields.`;

/** Everything the model calls need, precomputed once — JSON-serializable so
 *  it can live in an Inngest step result. */
export interface SelectContext {
  digestId: string;
  kind: DigestKind;
  system: string;
  initialUser: string;
  corpusUrls: string[]; // normalized URLs present in the fetched material
  existingIds: string[];
  thumbsNote: string; // for runs.notes — was this an exploration run (§8.0b)?
}

// The exploration floor (PRD §8.0b) is structural, not a model instruction:
// every other daily run gets no thumbs at all, so every pick that day is
// unsignalled — at least one item every two runs, guaranteed by code. Parity
// counts the daily editions already published, so a failed or skipped day
// doesn't break the alternation. Weeklies always see thumbs.
async function isExplorationRun(kind: DigestKind, date: string): Promise<boolean> {
  if (kind !== "daily") return false;
  const { rows } = await pool.query(
    `select count(*)::int as n from digests where kind = 'daily' and date < $1::date`,
    [date]
  );
  return rows[0].n % 2 === 1;
}

// The week's held[] entries, for the weekly's context. Held was write-only
// until 2026-09-27: dailies deferred long-form to Sunday, but the weekly saw
// only bare ids inside the "don't repeat" list and grounding rejected their
// URLs (long-form ages out of Sunday's fetch window). Sunday now receives
// them as explicit candidates, and their recorded urls join the corpus.
async function heldThisWeek(date: string): Promise<{ from: string; entries: any[] }[]> {
  // Window: back to the last weekly that actually published (its own held[]
  // is "held for next week"), never less than 7 days, never more than 35.
  // A fixed 7 days lost seven held items on 2026-10-16 because the 10/04 and
  // 10/11 weeklies failed and their week's held entries aged out unread.
  // An entry whose id has since been published as an item is dropped, and
  // the same id held twice keeps only its latest entry.
  const { rows } = await pool.query(
    `with since as (
       select least(
                $1::date - 7,
                coalesce((select max(date) from digests where kind = 'weekly' and date < $1::date), $1::date - 7)
              ) as d
     )
     select id, data->'held' as held from digests, since
     where date >= greatest(since.d, $1::date - 35) and date < $1::date
       and jsonb_array_length(coalesce(data->'held', '[]'::jsonb)) > 0
     order by date`,
    [date]
  );
  const published = await usedItemIds();
  const latest = new Map<string, string>(); // held id -> edition it was last held in
  for (const r of rows) for (const e of r.held ?? []) if (e?.id) latest.set(e.id, r.id);
  return rows
    .map((r: any) => ({
      from: r.id,
      entries: (r.held ?? []).filter(
        (e: any) => !e?.id || (!published.has(e.id) && latest.get(e.id) === r.id)
      ),
    }))
    .filter((r) => r.entries.length);
}

export async function buildSelectContext(opts: {
  kind: DigestKind;
  date: string; // YYYY-MM-DD, America/New_York
  results: SourceResult[];
  carriedIds: string[];
  docsOverride?: Record<string, string>;
}): Promise<SelectContext> {
  const [docs, recent, thumbsJson, existingIds, held, exploring, skills, workUpdates] = await Promise.all([
    loadDocs(opts.docsOverride),
    recentDigests(),
    thumbs(),
    usedItemIds(),
    opts.kind === "weekly" ? heldThisWeek(opts.date) : Promise.resolve([]),
    isExplorationRun(opts.kind, opts.date),
    selectSkillsSection(),
    workUpdatesSection(opts.date), // never throws: a failure costs the section, not the run
  ]);
  const thumbsSection = exploring
    ? "Withheld this run — this is an exploration run (§8.0b). Choose every item on the two axes alone; there is no thumb signal to rank by. In run_log, say this was an exploration run."
    : thumbsJson;
  const thumbCount = thumbsJson === "(none yet)" ? 0 : (JSON.parse(thumbsJson) as unknown[]).length;
  const thumbsNote = exploring ? "thumbs: withheld (exploration run)" : `thumbs: ${thumbCount} given`;
  const bundle = candidateBundle(opts.results);
  const corpus = urlsIn(
    opts.results.map((r) => (r.rawText ?? "") + JSON.stringify(r.candidates)).join("\n")
  );
  const heldLines: string[] = [];
  for (const h of held) {
    for (const e of h.entries) {
      if (typeof e?.url === "string" && e.url) corpus.add(normalizeUrl(e.url));
      heldLines.push(
        `- held in ${h.from}: ${e?.id ?? "?"} — ${e?.note ?? ""}${
          e?.url ? ` — url: ${e.url}` : " — (no url recorded; cite it only if it appears in today's bundle)"
        }`
      );
    }
  }
  const heldSection = heldLines.length
    ? `\n## Held for this Sunday — first-class candidates, not repeats\n\nThe week's dailies deferred these to today; that promise is the only reason holding is allowed. Include each as an item unless something in today's bundle genuinely beats it, and name every one you drop in run_log with the reason. Cite the recorded url; for the source date use the real publish date if today's bundle shows it, otherwise the date of the edition it was held in.\n\n${heldLines.join("\n")}\n`
    : "";
  const digestId = `${opts.date}-${opts.kind}`;

  const system = `${docs.prompt}

---

# SOURCES.md (the source list and selection filter)

${docs.sources}

---

# PROFILE.md (the only facts about her work you may assert)

${docs.profile}`;

  const userMsg = `Today is ${opts.date}. This is a **${opts.kind}** run. The digest id is "${digestId}".

Return ONE JSON object matching the schema below — no prose, no code fences.

${SCHEMA_SPEC}

Mechanical requirements (the validator enforces these):
- "id": "${digestId}", "type": "${opts.kind}", "date": "${opts.date}".
- New items only — do not include carried items; the pipeline appends them itself.${
    opts.carriedIds.length
      ? `\n- These item ids are already carrying forward today; do not re-select their stories as new items: ${opts.carriedIds.join(", ")}`
      : ""
  }
- On every item: "first_seen": "${digestId}", "carry_count": 0, "mastery": "unseen".${
    opts.kind === "daily"
      ? `\n- "diagram": null on every item — except at most ONE item may carry { "alt", "caption", "svg" }, only where the drawing lets why_it_matters be a sentence shorter (inline SVG, viewBox width ≤ 380, currentColor only, no external fonts/images/scripts). Most days: none.`
      : `\n- "diagram": null on every item — the weekly's synthesis diagram is top-level and written by the second pass.`
  }
- Item ids are kebab-case, stable, and must be NEW — never reuse an id from a previous edition. Already used: pick different ids than these if covering a related story: ${
    [...existingIds].slice(0, 200).join(", ") || "(none)"
  }.
- Every quiz_worthy item needs "concept" (1–4 lowercase words). Reuse an existing skills-map name when the item teaches the same idea; otherwise name it fresh. Non-quiz-worthy items: "concept": null.
- Every URL you cite must be copied verbatim from the candidate bundle below.
- Every sources[] entry needs "date" (YYYY-MM-DD) — copy the candidate's date. Never invent one; if a candidate shows no date, cite a dated source for the same story or pick a different candidate.
- "run_log": the structured object in the schema — counts, not lists. Every new item appears in "primers"; name the exploration pick if there was one; list at most 6 notable declines and count the rest in "dupes_skipped". Carry forward a standing issue only if it is still true today.${
    opts.kind === "daily"
      ? `\n- "diagram": null, "quiz": null, "task": null — daily.`
      : `\n- "diagram": null, "quiz": null, "task": null — a second pass writes the weekly extras from your selection; return null for all three even where the prompt describes them.`
  }

${heldSection}
## The last 8 editions (do not repeat these stories — held-for-Sunday entries above are the one exception)

${recent}

## Skills map (what she has seen, acted on, and proven)

${skills}
${workUpdates ? `\n${workUpdates}` : ""}
## Thumbs (ranking signal only — never exclusionary)

${thumbsSection}

## Candidate bundle

${bundle}`;

  return {
    digestId,
    kind: opts.kind,
    system,
    initialUser: userMsg,
    corpusUrls: [...corpus],
    existingIds: [...existingIds],
    thumbsNote,
  };
}

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** One select model call. In the Inngest function this is its own durable
 *  step, so each validation attempt gets its own invocation and its own
 *  timeout window — three attempts in one invocation is how run #1 hit 504. */
export async function selectAttempt(ctx: SelectContext, messages: ChatMessage[]) {
  // 32k leaves room for a reasoning pass before the JSON — 16k proved tight.
  return callModel({ model: SELECT_MODEL, system: ctx.system, messages, maxOutputTokens: 32_000, timeoutMs: 720_000, streamThinking: true }); // 80s under the 800s ceiling; stalls are caught by idleMs
}

export interface Evaluation {
  digest: Digest | null;
  errors: string[];
  warnings: string[];
}

/** Deterministic: parse + validate + grounding + id-reuse. Safe outside a step. */
export function evaluateReply(ctx: SelectContext, text: string): Evaluation {
  const corpus = new Set(ctx.corpusUrls);
  const existing = new Set(ctx.existingIds);
  try {
    const digest = parseJson(text);
    const v = validateDigest(digest, ctx.kind, "items");
    const errors = [...v.errors, ...groundingErrors(digest, corpus)];
    const dupes = (digest.items ?? [])
      .map((it: any) => it?.id)
      .filter((id: any) => typeof id === "string" && existing.has(id));
    if (dupes.length)
      errors.push(
        `item id(s) already used by a previous edition: ${dupes.join(", ")} — if this is the same story it's a repeat (drop it); if it's new coverage, use a fresh id`
      );
    // run_log shape is audited, never enforced — a run doesn't fail over its own log
    return {
      digest: errors.length ? null : (digest as Digest),
      errors,
      warnings: [...v.warnings, ...runLogWarnings(digest.run_log)],
    };
  } catch (e) {
    return { digest: null, errors: [`reply was not parseable JSON: ${String(e).slice(0, 200)}`], warnings: [] };
  }
}

export function retryMessage(errors: string[]): string {
  return `validateDigest() rejected that. Fix every error and return the corrected, complete JSON object (no prose):\n\n${errors
    .map((e) => `- ${e}`)
    .join("\n")}`;
}

// ---------------------------------------------------------------------------
// Weekly second pass — diagram, quiz, task, written FROM the first pass's
// selection. Split from the select call because one generation carrying
// items + SVG + quiz + task was measured blowing through Vercel's 800s
// Fluid ceiling (the 2026-09-20 weekly, twice); two calls halve the output
// per invocation, and each gets its own durable step. PRD §7 records this.

const EXTRAS_SCHEMA = `## Exact output schema — ONE JSON object with exactly these three top-level keys:

{
  "diagram": {
    "mode": "week|concept",
    "concept": "named when mode is concept, else null",
    "alt": "one sentence for screen readers",
    "caption": "one or two sentences; a 'week' caption must say the structure is a synthesis",
    "svg": "<svg viewBox=…>…</svg>"
  },
  "quiz": [ { "item": "<item id from the digest>", "type": "mc|short", "prompt": "…", "correct": "the right answer", "distractors": ["plausible", "plausible", "plausible"], "explanation": "why the right one is right, and why the tempting wrong one isn't" } ],
  "task": { "title": "…", "est_minutes": 20, "verifies": ["<item id>"], "steps": ["…"], "keeps": "one line — what she keeps afterwards" }
}

Exactly 5 quiz questions. "mc" returns "correct" (the right answer, a string) and "distractors" (three wrong ones) — NEVER "options" or an answer index: you do not choose the order, the pipeline shuffles and places the correct answer. Distractors must be about as long and as specific as the correct answer. "short" has "answer" as the model answer string, and no options/correct/distractors. The svg is complete and inline — no external references, no scripts.`;

/** JSON-serializable, so it can live in an Inngest step result. */
export interface ExtrasContext {
  system: string;
  initialUser: string;
  /** earlier items the quiz may ask about for spaced review (skills map) */
  reviewIds: string[];
}

export async function buildExtrasContext(
  digest: Digest,
  docsOverride?: Record<string, string>
): Promise<ExtrasContext> {
  const docs = await loadDocs(docsOverride);
  // spaced review (skills map): earlier items whose concepts need checking
  const review = await quizReviewPool(digest.items.map((i) => i.id));
  // the pipeline prompt carries the weekly diagram/quiz/task rules; SOURCES.md
  // is selection-time material and stays out of this call
  const system = `${docs.prompt}

---

# PROFILE.md (the only facts about her work you may assert)

${docs.profile}`;

  const compact = {
    id: digest.id,
    date: digest.date,
    items: digest.items.map((it: any) => {
      const { media, ...rest } = it;
      return media ? { ...rest, media: { ...media, thumb: undefined } } : rest;
    }),
    shipped: (digest.shipped ?? []).map((s: any) => s.line),
    held: (digest.held ?? []).map((h: any) => ({ id: h.id, note: h.note })),
  };

  const initialUser = `The weekly digest's items are already selected and written (below). Your job is only the second pass: the diagram, the quiz, and the task, per the prompt's weekly sections.

Return ONE JSON object matching the schema below — no prose, no code fences.

${EXTRAS_SCHEMA}

Mechanical requirements (the validator enforces these):
- Exactly 5 quiz questions; every "item" is one of these item ids: ${digest.items
    .map((i) => i.id)
    .join(", ")}${review.itemIds.length ? ` — or, for at most two review questions, one of the skills-map ids: ${review.itemIds.join(", ")}` : ""}
- Every task "verifies" entry is one of this week's item ids.
- diagram.mode is the honest pick per the prompt — a forced "week" diagram is worse than a clean "concept" one.

${review.section}
## The digest (first pass output)

${JSON.stringify(compact, null, 1)}`;

  return { system, initialUser, reviewIds: review.itemIds };
}

/** One extras model call — its own durable step in the Inngest function. */
export async function extrasAttempt(ctx: ExtrasContext, messages: ChatMessage[]) {
  return callModel({ model: SELECT_MODEL, system: ctx.system, messages, maxOutputTokens: 20_000, timeoutMs: 720_000, streamThinking: true }); // 80s under the 800s ceiling; stalls are caught by idleMs
}

/** Deterministic: parse + place mc answers + merge + full weekly validation.
 *  Safe outside a step. The model returns correct + distractors (Patch 2 —
 *  position bias); the stored shape stays options/answer, placed here. */
export function evaluateExtrasReply(digest: Digest, text: string, reviewIds: string[] = []): Evaluation {
  try {
    const extras = parseJson(text);
    const shapeErrors = quizShapeErrors(extras.quiz);
    if (shapeErrors.length) return { digest: null, errors: shapeErrors, warnings: [] };
    const merged: any = {
      ...digest,
      diagram: extras.diagram ?? null,
      quiz: Array.isArray(extras.quiz) ? placeMcAnswers(extras.quiz, digest.id) : extras.quiz ?? null,
      task: extras.task ?? null,
    };
    const v = validateDigest(merged, "weekly");
    const errors = [...v.errors];
    const ids = new Set(digest.items.map((i) => i.id));
    const review = new Set(reviewIds);
    let reviewUsed = 0;
    (Array.isArray(extras.quiz) ? extras.quiz : []).forEach((q: any, i: number) => {
      if (typeof q?.item !== "string" || !q.item || ids.has(q.item)) return;
      if (review.has(q.item)) reviewUsed++;
      else errors.push(`quiz[${i}].item "${q.item}" is not an item id in this digest or the skills-map review list`);
    });
    if (reviewUsed > 2) errors.push(`${reviewUsed} quiz questions use review items — at most two (the rest come from this week)`);
    return { digest: errors.length ? null : (merged as Digest), errors, warnings: v.warnings };
  } catch (e) {
    return { digest: null, errors: [`reply was not parseable JSON: ${String(e).slice(0, 200)}`], warnings: [] };
  }
}

// The composed loop, for the CLI runner (no per-invocation timeout there).
// The Inngest function drives the same pieces with one step per attempt.
export async function selectAndWrite(opts: {
  kind: DigestKind;
  date: string;
  results: SourceResult[];
  carriedIds: string[];
}): Promise<Selection> {
  const ctx = await buildSelectContext(opts);
  const messages: ChatMessage[] = [{ role: "user", content: ctx.initialUser }];
  let costUsd = 0;
  let lastErrors: string[] = [];

  // up to two retries with the error text in the prompt (PRD §6.1)
  let selection: Selection | null = null;
  for (let attempt = 1; attempt <= 3 && !selection; attempt++) {
    const call = await selectAttempt(ctx, messages);
    costUsd += call.costUsd;
    const ev = evaluateReply(ctx, call.text);
    if (ev.digest)
      selection = { digest: ev.digest, attempts: attempt, costUsd, warnings: ev.warnings, thumbsNote: ctx.thumbsNote };
    else {
      lastErrors = ev.errors;
      messages.push({ role: "assistant", content: call.text });
      messages.push({ role: "user", content: retryMessage(ev.errors) });
    }
  }
  if (!selection) throw new Error(`select+write failed validation after 3 attempts:\n${lastErrors.join("\n")}`);
  if (opts.kind !== "weekly") return selection;

  // weekly second pass, same retry contract
  const exCtx = await buildExtrasContext(selection.digest);
  const exMessages: ChatMessage[] = [{ role: "user", content: exCtx.initialUser }];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const call = await extrasAttempt(exCtx, exMessages);
    costUsd += call.costUsd;
    const ev = evaluateExtrasReply(selection.digest, call.text, exCtx.reviewIds);
    if (ev.digest)
      return {
        digest: ev.digest,
        attempts: selection.attempts + attempt,
        costUsd,
        warnings: [...selection.warnings, ...ev.warnings],
        thumbsNote: ctx.thumbsNote,
      };
    lastErrors = ev.errors;
    exMessages.push({ role: "assistant", content: call.text });
    exMessages.push({ role: "user", content: retryMessage(ev.errors) });
  }
  throw new Error(`weekly extras failed validation after 3 attempts:\n${lastErrors.join("\n")}`);
}
