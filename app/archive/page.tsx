import { getArchiveItems, type ArchiveRow as ArchiveItem } from "@/lib/queries";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ArchiveRow } from "@/components/ArchiveRow";
import { isSignedIn } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Every unexpired, unremoved item, newest first, grouped loosely by week
// (PRD §8.1 — the archive's unit is the item, not the edition). Rows link to
// the item in its edition; signed in, a swipe reveals Keep / Remove.

const DAY_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const WEEK_FMT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

// Monday of the week containing an ISO date, as an ISO date.
function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

function weekLabel(monday: string, thisMonday: string): string {
  if (monday === thisMonday) return "This week";
  const days = (Date.parse(thisMonday) - Date.parse(monday)) / 86400000;
  if (days === 7) return "Last week";
  return `Week of ${WEEK_FMT.format(new Date(`${monday}T00:00:00Z`))}`;
}

// Filtered by tag via ?tag= — reached by tapping a tag chip on any item (her
// idea, 2026-10-16: "show me all the shifts"). Same list rules as the plain
// archive: expired and removed stay hidden, kept items stay.
const TAGS = ["shift", "lesson", "technique", "debate", "landscape"] as const;

export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const { tag: rawTag } = await searchParams;
  const tag = TAGS.find((t) => t === rawTag) ?? null;
  const [all, editable] = await Promise.all([getArchiveItems(), isSignedIn()]);
  const items = tag ? all.filter((it) => it.tag === tag) : all;

  const thisMonday = mondayOf(new Date().toISOString().slice(0, 10));
  const weeks: { label: string; rows: ArchiveItem[] }[] = [];
  for (const row of items) {
    const label = weekLabel(mondayOf(row.date), thisMonday);
    const last = weeks[weeks.length - 1];
    if (last && last.label === label) last.rows.push(row);
    else weeks.push({ label, rows: [row] });
  }

  return (
    <div className="frame">
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      <h1 className="page-title">{tag ? <>Archive · <span className={`title-tag tag-text-${tag}`}>{tag}</span></> : "Archive"}</h1>
      {/* no kept count here — the Kept screen is the only place one appears (§8.1) */}
      <p className="meta-line">
        {items.length} item{items.length === 1 ? "" : "s"} · <a href="/kept">Kept</a> · <a href="/skills">Skills</a>
      </p>
      <nav className="tag-filter" aria-label="Filter by tag">
        <a href="/archive" className={tag ? "" : "on"} aria-current={tag ? undefined : "page"}>
          all
        </a>
        {TAGS.map((t) => (
          <a key={t} href={`/archive?tag=${t}`} className={tag === t ? "on" : ""} aria-current={tag === t ? "page" : undefined}>
            <span className={`dot dot-${t}`} />
            {t}
          </a>
        ))}
      </nav>
      {editable && (
        <p className="archive-hint">
          Keep what you&rsquo;ve done something with: swipe a row left (or hover, on a laptop) and tap Keep.
        </p>
      )}

      <div className="archive-list">
        {weeks.map((week) => (
          <section key={week.label}>
            <p className="week-label">{week.label}</p>
            {week.rows.map((row) => (
              <ArchiveRow
                key={row.item_id}
                id={row.item_id}
                href={`/d/${row.edition_id}#${row.item_id}`}
                tag={row.tag}
                headline={row.headline}
                date={DAY_FMT.format(new Date(`${row.date}T00:00:00Z`))}
                kept={row.kept}
                editable={editable}
              />
            ))}
          </section>
        ))}
        {items.length === 0 && (
          <div className="quiet">
            <h2>{tag ? `No ${tag} items in the last 60 days.` : "Nothing here yet."}</h2>
            <p>Items land in the archive as editions arrive, and clear themselves after 60 days.</p>
          </div>
        )}
      </div>

      <footer className="archive-foot">
        <p className="expiry-note">
          Anything you don&rsquo;t keep clears itself after 60 days.

        </p>
        <ThemeToggle />
      </footer>
    </div>
  );
}
