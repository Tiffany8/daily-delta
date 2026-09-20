import { getArchiveItems, type ArchiveRow } from "@/lib/queries";
import { ThemeToggle } from "@/components/ThemeToggle";

export const dynamic = "force-dynamic";

// Every unexpired, unremoved item, newest first, grouped loosely by week
// (PRD §8.1 — the archive's unit is the item, not the edition). Read-only in
// step 2: rows link to the edition; Keep/Remove arrive with state sync.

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

export default async function ArchivePage() {
  const items = await getArchiveItems();
  const kept = items.filter((it) => it.kept).length;

  const thisMonday = mondayOf(new Date().toISOString().slice(0, 10));
  const weeks: { label: string; rows: ArchiveRow[] }[] = [];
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
      <h1 className="page-title">Archive</h1>
      <p className="meta-line">
        {items.length} item{items.length === 1 ? "" : "s"}
        {kept > 0 && ` · ${kept} kept`}
      </p>

      <div className="archive-list">
        {weeks.map((week) => (
          <section key={week.label}>
            <p className="week-label">{week.label}</p>
            {week.rows.map((row) => (
              <a
                key={row.item_id}
                className={`archive-row${row.kept ? " kept" : ""}`}
                href={`/d/${row.edition_id}#${row.item_id}`}
              >
                <span className={`dot dot-${row.tag}`} />
                <span className="headline">{row.headline}</span>
                <span className="row-date">{DAY_FMT.format(new Date(`${row.date}T00:00:00Z`))}</span>
              </a>
            ))}
          </section>
        ))}
        {items.length === 0 && (
          <div className="quiet">
            <h2>Nothing here yet.</h2>
            <p>Items land in the archive as editions arrive, and clear themselves after 60 days.</p>
          </div>
        )}
      </div>

      <footer className="archive-foot">
        <p className="expiry-note">Anything you don&rsquo;t keep clears itself after 60 days.</p>
        <ThemeToggle />
      </footer>
    </div>
  );
}
