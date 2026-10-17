// run_log — the select model's audit of its own pass (PRD §6, prompt §run_log).
// Structured since 2026-10-16. As one free-text line it grew 2k → 8.4k chars in
// three weeks: the model enumerated every candidate it declined, and each run
// was shown the last eight logs, so it re-litigated old declines ("declined
// again, same reasoning as 10/15"). Now: counts instead of lists, caps on the
// lists that remain, and the next run sees only standing_issues.
//
// It's an audit trail, never rendered to her, and never worth failing a run
// over — shape problems are warnings. Old editions keep their string logs.

export interface RunLog {
  candidates: Partial<Record<"lab" | "practitioner" | "video" | "tier2" | "landscape", number>>;
  picks: { id: string; why: string }[];
  exploration_pick: string | null;
  primers: Record<string, boolean>;
  held: { id: string; why: string }[];
  held_dropped?: { id: string; why: string }[];
  declined_notable: { what: string; why: string }[];
  dupes_skipped: number;
  standing_issues: string[];
  failed_sources: string[];
}

export const RUN_LOG_CAPS = { declined_notable: 6, standing_issues: 4, chars: 3000 };

export const RUN_LOG_SPEC = `"run_log": {                      // the audit of this pass — structured, compact, never shown to her
    "candidates": { "lab": 0, "practitioner": 0, "video": 0, "tier2": 0, "landscape": 0 },   // counts by source class
    "picks": [ { "id": "item-id", "why": "one line: why this earned a slot" } ],
    "exploration_pick": "item-id or null",            // the unsignalled pick (§8.0b)
    "primers": { "item-id": true },                   // the primer judgment for every new item
    "held": [ { "id": "held-id", "why": "one line" } ],
    "held_dropped": [ { "id": "held-id", "why": "one line" } ],   // weekly only: held candidates not used
    "declined_notable": [ { "what": "short label", "why": "one phrase" } ],   // at most 6 — near-misses worth auditing, NOT every decline
    "dupes_skipped": 0,                               // a COUNT of already-covered/routine candidates — never list them
    "standing_issues": [ "one line each" ],           // at most 4 — recurring source problems still true today
    "failed_sources": [ "source-id:status" ]
  }`;

/** Warnings only — a run never fails over its own audit log. */
export function runLogWarnings(log: unknown): string[] {
  const w: string[] = [];
  if (log == null) return ["run_log missing"];
  if (typeof log === "string") return ["run_log is a free-text string — expected the structured object"];
  if (typeof log !== "object") return ["run_log is not an object"];
  const r = log as any;
  for (const k of ["candidates", "picks", "primers", "declined_notable", "standing_issues", "failed_sources"]) {
    if (!(k in r)) w.push(`run_log.${k} missing`);
  }
  if (typeof r.dupes_skipped !== "number") w.push("run_log.dupes_skipped should be a count (number)");
  if (Array.isArray(r.declined_notable) && r.declined_notable.length > RUN_LOG_CAPS.declined_notable)
    w.push(`run_log.declined_notable has ${r.declined_notable.length} entries (cap ${RUN_LOG_CAPS.declined_notable})`);
  if (Array.isArray(r.standing_issues) && r.standing_issues.length > RUN_LOG_CAPS.standing_issues)
    w.push(`run_log.standing_issues has ${r.standing_issues.length} entries (cap ${RUN_LOG_CAPS.standing_issues})`);
  const size = JSON.stringify(r).length;
  if (size > RUN_LOG_CAPS.chars) w.push(`run_log is ${size} chars (budget ${RUN_LOG_CAPS.chars})`);
  return w;
}

/** The only part of a previous log the next run sees. */
export function standingIssues(log: unknown): string[] {
  const s = (log as any)?.standing_issues;
  return Array.isArray(s) ? s.filter((x) => typeof x === "string").slice(0, RUN_LOG_CAPS.standing_issues) : [];
}

/** Compact text for runs.notes. Legacy string logs pass through. */
export function formatRunLog(log: unknown): string {
  if (log == null) return "";
  if (typeof log === "string") return `run_log: ${log}`;
  const r = log as Partial<RunLog>;
  const c = r.candidates ?? {};
  const lines = [
    `run_log: candidates ${Object.entries(c).map(([k, v]) => `${k} ${v}`).join(", ") || "?"}; dupes skipped ${r.dupes_skipped ?? "?"}`,
    `  picks: ${(r.picks ?? []).map((p) => `${p.id} (${p.why})`).join("; ") || "none"}`,
    `  exploration: ${r.exploration_pick ?? "none"} · primers: ${Object.entries(r.primers ?? {}).map(([k, v]) => `${k} ${v ? "yes" : "no"}`).join(", ") || "none"}`,
  ];
  if (r.held?.length) lines.push(`  held: ${r.held.map((h) => `${h.id} (${h.why})`).join("; ")}`);
  if (r.held_dropped?.length) lines.push(`  held dropped: ${r.held_dropped.map((h) => `${h.id} (${h.why})`).join("; ")}`);
  if (r.declined_notable?.length) lines.push(`  declined: ${r.declined_notable.map((d) => `${d.what} (${d.why})`).join("; ")}`);
  if (r.standing_issues?.length) lines.push(`  standing: ${r.standing_issues.join(" | ")}`);
  if (r.failed_sources?.length) lines.push(`  failed: ${r.failed_sources.join(", ")}`);
  return lines.join("\n");
}
