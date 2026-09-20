// source health — SOURCES.md "Source health" / PRD §7. Per-source status
// codes already land in runs.sources_ok / runs.sources_bad at closeRun; this
// is the other half: any source failing three consecutive runs is named once
// in the digest footer. Once means once — the line appears on the run where
// the streak reaches three and not on the runs after it. A line she'll see,
// not a standing alert.

import { pool } from "../lib/db";
import { SOURCES } from "./sources";

/** sources_bad entries are `id:status` — strip to ids. */
const ids = (bad: unknown): Set<string> =>
  new Set(((bad as string[] | null) ?? []).map((s) => s.split(":")[0]));

/**
 * The footer line for sources whose failure streak reached exactly three
 * with this run, or null. `todayBad` is this run's sources_bad. The streak
 * counts runs that recorded source outcomes (daily and weekly both fetch);
 * a run that died before closeRun recorded nothing and doesn't count.
 */
export async function sourceHealthNote(todayBad: string[]): Promise<string | null> {
  const today = ids(todayBad);
  if (today.size === 0) return null;

  // The three most recent completed fetch passes, newest first. This run's
  // row is still open (sources land at closeRun), so it can't match.
  const { rows } = await pool.query(
    `select sources_bad from runs
     where sources_ok is not null or sources_bad is not null
     order by started_at desc limit 3`
  );
  if (rows.length < 2) return null;
  const prev = rows.map((r: any) => ids(r.sources_bad));

  const names = SOURCES.filter(
    (s) =>
      today.has(s.id) &&
      prev[0].has(s.id) &&
      prev[1].has(s.id) &&
      !prev[2]?.has(s.id) // streak is exactly three — named once, not daily
  ).map((s) => s.name);

  if (names.length === 0) return null;
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} ${names.length === 1 ? "has" : "have"} failed to fetch for the last three runs.`;
}
