import { Edition } from "@/components/Edition";
import { FirstRun } from "@/components/Pwa";
import { statesForEdition } from "@/lib/state";
import { getLatestDaily, getAdjacent } from "@/lib/queries";

export const dynamic = "force-dynamic";

// today's daily — or the most recent one if today's hasn't run (PRD §9.1)
export default async function TodayPage() {
  const row = await getLatestDaily();
  if (!row) {
    return (
      <div className="frame">
        <p className="meta-line">No editions imported yet — run `npm run import`.</p>
      </div>
    );
  }
  const [{ prev, next }, states] = await Promise.all([
    getAdjacent(row.date, row.id),
    statesForEdition((row.data.items ?? []).map((it) => it.id)),
  ]);
  return (
    <>
      <FirstRun />
      <Edition digest={row.data} number={row.number} prev={prev} next={next} states={states} />
    </>
  );
}
