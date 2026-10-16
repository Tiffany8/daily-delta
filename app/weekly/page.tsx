import { Edition } from "@/components/Edition";
import { statesForEdition } from "@/lib/state";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getLatestWeekly, getAdjacent } from "@/lib/queries";

export const dynamic = "force-dynamic";

// the latest weekly (PRD §9.1). The quiz renders read-only until step 5+7
// bring the graded version — reveal-the-answer only, nothing writes.
export default async function WeeklyPage() {
  const row = await getLatestWeekly();
  if (!row) {
    return (
      <div className="frame">
        <div className="quiet">
          <h2>No weekly yet.</h2>
          <p>The first one lands on a Sunday.</p>
        </div>
        <footer className="page-footer">
          <p className="note" />
          <p className="note nav-links">
            <a href="/">Today</a>
            <a href="/archive">Archive</a>
            <ThemeToggle />
          </p>
        </footer>
      </div>
    );
  }
  const [{ prev, next }, states] = await Promise.all([
    getAdjacent(row.date, row.id),
    statesForEdition((row.data.items ?? []).map((it) => it.id)),
  ]);
  return <Edition digest={row.data} number={row.number} prev={prev} next={next} states={states} />;
}
