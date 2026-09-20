// validateDigest (PRD §6.1) — runs before anything is written to the database.
// In the pipeline its failures are fed back to the model for up to two retries;
// at import time they are reported, never coerced.

import { TAGS, TOPICS, ACTION_KINDS, type DigestKind } from "./digest";

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

const HEADLINE_HARD = 14; // words — hard fail above (§4.3)
const HEADLINE_WARN = 12; // warn above

const NEW_ITEM_CAP: Record<DigestKind, number> = { daily: 3, weekly: 4 };
const MASTERY = ["unseen", "seen", "acted", "verified"];
const TIERS = [1, 1.5, 2];

// Vendor cap (§4.4): a company's own channels count as one company.
// A slot is attributed to a vendor only when every source is that vendor's own channel.
const VENDOR_DOMAINS: Record<string, string[]> = {
  anthropic: ["anthropic.com", "claude.com", "claude.ai"],
  openai: ["openai.com"],
  google: ["blog.google", "deepmind.google", "developers.googleblog.com"],
  meta: ["about.fb.com", "ai.meta.com"],
  xai: ["x.ai"],
  deepseek: ["deepseek.com"],
  vercel: ["vercel.com"],
};

function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

function isHttpUrl(u: unknown): boolean {
  if (typeof u !== "string") return false;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function vendorOf(url: string): string | null {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  for (const [vendor, domains] of Object.entries(VENDOR_DOMAINS)) {
    if (domains.some((d) => host === d || host.endsWith("." + d))) return vendor;
  }
  return null;
}

// data is untyped on purpose: the fixtures predate parts of the v1.1 contract
// and the validator's job is to say exactly where they diverge.
//
// phase — the weekly is written in two model calls (PRD §7): "items" validates
// the first call's output, where diagram/quiz/task must still be null; "full"
// (the default, and the only phase for daily) requires them.
export function validateDigest(
  data: any,
  kind: DigestKind,
  phase: "items" | "full" = "full"
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => errors.push(m);
  const warn = (m: string) => warnings.push(m);

  // --- top level ---
  if (typeof data !== "object" || data === null) {
    return { errors: ["digest is not an object"], warnings };
  }
  if (typeof data.id !== "string" || !data.id) err(`missing top-level "id"`);
  if (data.type !== kind) err(`"type" is ${JSON.stringify(data.type)}, expected "${kind}"`);
  if (typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date))
    err(`"date" is not YYYY-MM-DD`);
  if (data.id && data.date && data.id !== `${data.date}-${kind}`)
    warn(`"id" ${JSON.stringify(data.id)} does not match "<date>-<kind>" (${data.date}-${kind})`);
  for (const legacy of ["edition"]) {
    if (legacy in data) err(`unknown top-level key "${legacy}" (pre-v1.1 leftover)`);
  }
  if (!Array.isArray(data.items)) {
    err(`"items" is not an array`);
    return { errors, warnings };
  }

  // --- item count within the cap for the kind (carried items don't count, §8) ---
  const newItems = data.items.filter((it: any) => (it?.carry_count ?? 0) === 0);
  if (newItems.length > NEW_ITEM_CAP[kind])
    err(`${newItems.length} new items — the ${kind} cap is ${NEW_ITEM_CAP[kind]} (§4.1)`);
  const carried = data.items.filter((it: any) => (it?.carry_count ?? 0) > 0);
  if (carried.length > 4)
    warn(`${carried.length} carried items — v2 caps the carried list at 4 (§8)`);

  // --- per item ---
  const seenIds = new Set<string>();
  data.items.forEach((it: any, i: number) => {
    const label = `items[${i}]${it?.id ? ` (${it.id})` : ""}`;
    if (typeof it?.id !== "string" || !it.id) err(`${label}: missing "id"`);
    else if (seenIds.has(it.id)) err(`${label}: duplicate item id in this edition`);
    else seenIds.add(it.id);

    if (!TAGS.includes(it?.tag)) err(`${label}: tag ${JSON.stringify(it?.tag)} not in {${TAGS.join(", ")}}`);

    if (typeof it?.headline !== "string" || !it.headline) err(`${label}: missing "headline"`);
    else {
      const w = wordCount(it.headline);
      if (w > HEADLINE_HARD) err(`${label}: headline is ${w} words (hard limit ${HEADLINE_HARD}): "${it.headline}"`);
      else if (w > HEADLINE_WARN) warn(`${label}: headline is ${w} words (target under ${HEADLINE_WARN})`);
    }

    if (typeof it?.why_it_matters !== "string" || !it.why_it_matters)
      err(`${label}: missing "why_it_matters"`);
    if (!TOPICS.includes(it?.topic)) err(`${label}: topic ${JSON.stringify(it?.topic)} not in {${TOPICS.join(", ")}}`);
    if (!TIERS.includes(it?.tier)) err(`${label}: tier ${JSON.stringify(it?.tier)} not in {1, 1.5, 2}`);
    if (typeof it?.convergence !== "number") err(`${label}: missing numeric "convergence"`);

    // sources: real http(s) URLs with publish dates (§4.3)
    if (!Array.isArray(it?.sources) || it.sources.length === 0) err(`${label}: no sources`);
    else
      it.sources.forEach((s: any, j: number) => {
        if (!isHttpUrl(s?.url)) err(`${label}.sources[${j}]: not an http(s) URL: ${JSON.stringify(s?.url)}`);
        if (typeof s?.name !== "string" || !s.name) err(`${label}.sources[${j}]: missing "name"`);
        if (typeof s?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s.date))
          err(`${label}.sources[${j}]: missing publish date`);
      });

    // action
    const ak = it?.action?.kind;
    if (!ACTION_KINDS.includes(ak)) err(`${label}: action.kind ${JSON.stringify(ak)} not in {${ACTION_KINDS.join(", ")}}`);
    else if (ak === "change") {
      if (!Array.isArray(it.action.steps) || it.action.steps.length === 0)
        err(`${label}: action "change" has no steps`);
      if (typeof it.action.target !== "string" || !it.action.target)
        err(`${label}: action "change" has no target`);
    } else if (ak === "read") {
      if (!isHttpUrl(it.action.url)) err(`${label}: action "read" url is not http(s)`);
      if (!Array.isArray(it.action.highlights) || it.action.highlights.length === 0)
        err(`${label}: action "read" has no highlights`);
    }

    if (it?.diagram !== null && it?.diagram !== undefined)
      err(`${label}: item diagram must be null (§4.1)`);
    if (typeof it?.quiz_worthy !== "boolean") warn(`${label}: missing "quiz_worthy"`);
    if (typeof it?.first_seen !== "string" || !it.first_seen) err(`${label}: missing "first_seen"`);
    if (typeof it?.carry_count !== "number") err(`${label}: missing "carry_count"`);
    if (!MASTERY.includes(it?.mastery)) err(`${label}: mastery ${JSON.stringify(it?.mastery)} not in {${MASTERY.join(", ")}}`);

    if (it?.media != null) {
      const m = it.media;
      if (m.kind !== "video") warn(`${label}: media.kind ${JSON.stringify(m.kind)} is not "video"`);
      if (!isHttpUrl(m.url)) err(`${label}: media.url is not http(s)`);
      if (typeof m.thumb !== "string" || !m.thumb) warn(`${label}: media has no thumb`);
      if (typeof m.minutes !== "number") warn(`${label}: media has no minutes`);
      if (typeof m.channel !== "string" || !m.channel) warn(`${label}: media has no channel`);
    }

    if (it?.primer != null) {
      if (typeof it.primer.term !== "string" || !Array.isArray(it.primer.text) || it.primer.text.length === 0)
        err(`${label}: primer must have "term" and non-empty "text"`);
    }
  });

  // --- vendor cap (§4.4): at most 2 new slots from any one company's own channels ---
  const byVendor = new Map<string, string[]>();
  for (const it of newItems) {
    if (!Array.isArray(it?.sources) || it.sources.length === 0) continue;
    const vendors = it.sources.map((s: any) => (isHttpUrl(s?.url) ? vendorOf(s.url) : null));
    const first = vendors[0];
    if (first && vendors.every((v: string | null) => v === first)) {
      byVendor.set(first, [...(byVendor.get(first) ?? []), it.id ?? "?"]);
    }
  }
  for (const [vendor, ids] of byVendor) {
    if (ids.length > 2) err(`vendor cap: ${ids.length} new slots sourced only from ${vendor} (${ids.join(", ")}) — max 2 (§4.4)`);
  }

  // --- shipped / held ---
  if (!Array.isArray(data.shipped)) warn(`missing "shipped" array`);
  else
    data.shipped.forEach((s: any, i: number) => {
      if (typeof s?.line !== "string" || !s.line) err(`shipped[${i}]: missing "line"`);
      if (typeof s?.id !== "string" || !s.id) warn(`shipped[${i}]: missing "id" (pre-v1.1 shape)`);
      if (!("action" in (s ?? {}))) warn(`shipped[${i}]: missing "action" (pre-v1.1 shape)`);
      if (!Array.isArray(s?.sources) || s.sources.length === 0) err(`shipped[${i}]: no sources`);
      else
        s.sources.forEach((src: any, j: number) => {
          if (!isHttpUrl(src?.url)) err(`shipped[${i}].sources[${j}]: not an http(s) URL`);
        });
    });
  if (!Array.isArray(data.held)) warn(`missing "held" array`);
  else
    data.held.forEach((h: any, i: number) => {
      if (typeof h?.id !== "string" || !h.id) err(`held[${i}]: missing "id"`);
      if (typeof h?.note !== "string" || !h.note) err(`held[${i}]: missing "note"`);
    });

  // --- weekly requirements: a diagram, exactly 5 quiz questions, a task ---
  if (kind === "weekly" && phase === "items") {
    // first pass selects and writes items only — the extras come from pass two
    if (data.diagram != null) err(`weekly first pass: "diagram" must be null — the second pass writes it`);
    if (data.quiz != null) err(`weekly first pass: "quiz" must be null — the second pass writes it`);
    if (data.task != null) err(`weekly first pass: "task" must be null — the second pass writes it`);
  } else if (kind === "weekly") {
    const d = data.diagram;
    if (!d) err(`weekly has no diagram`);
    else {
      if (d.mode !== "week" && d.mode !== "concept") err(`diagram.mode ${JSON.stringify(d.mode)} not in {week, concept}`);
      if (d.mode === "concept" && (typeof d.concept !== "string" || !d.concept))
        err(`diagram.mode "concept" requires "concept" to be named`);
      if (typeof d.svg !== "string" || !d.svg.includes("<svg")) err(`diagram has no inline svg`);
      if (typeof d.alt !== "string" || !d.alt) err(`diagram has no alt text`);
      if (typeof d.caption !== "string" || !d.caption) err(`diagram has no caption`);
    }

    if (!Array.isArray(data.quiz) || data.quiz.length !== 5)
      err(`weekly has ${Array.isArray(data.quiz) ? data.quiz.length : "no"} quiz questions — exactly 5 required (§4.6)`);
    (Array.isArray(data.quiz) ? data.quiz : []).forEach((q: any, i: number) => {
      if (typeof q?.item !== "string" || !q.item) err(`quiz[${i}]: missing "item"`);
      if (q?.type !== "mc" && q?.type !== "short") err(`quiz[${i}]: type ${JSON.stringify(q?.type)} not in {mc, short}`);
      if (typeof q?.prompt !== "string" || !q.prompt) err(`quiz[${i}]: missing "prompt"`);
      if (typeof q?.explanation !== "string" || !q.explanation) err(`quiz[${i}]: missing "explanation"`);
      if (q?.type === "mc") {
        if (!Array.isArray(q.options) || q.options.length < 2) err(`quiz[${i}]: mc question needs options`);
        else if (typeof q.answer !== "number" || q.answer < 0 || q.answer >= q.options.length)
          err(`quiz[${i}]: mc answer ${JSON.stringify(q.answer)} is not a valid option index`);
      }
    });

    const t = data.task;
    if (!t) err(`weekly has no task`);
    else {
      if (typeof t.title !== "string" || !t.title) err(`task: missing "title"`);
      if (typeof t.est_minutes !== "number") err(`task: missing "est_minutes"`);
      if (!Array.isArray(t.verifies)) err(`task: missing "verifies"`);
      if (!Array.isArray(t.steps) || t.steps.length === 0) err(`task: missing "steps"`);
      if (typeof t.keeps !== "string" || !t.keeps) warn(`task: missing "keeps"`);
    }
  } else {
    // daily: no diagram, and quiz/task stay null (§4.1)
    if (data.diagram != null) err(`daily has a diagram — must be null (§4.1)`);
    if (data.quiz != null) err(`daily has a quiz — weekly only`);
    if (data.task != null) err(`daily has a task — weekly only`);
  }

  return { errors, warnings };
}
