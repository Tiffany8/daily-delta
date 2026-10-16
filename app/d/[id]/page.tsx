import { notFound } from "next/navigation";
import { Edition } from "@/components/Edition";
import { statesForEdition } from "@/lib/state";
import { getEdition, getAdjacent } from "@/lib/queries";

export const dynamic = "force-dynamic";

// any edition, with prev/next (PRD §9.1)
export default async function EditionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await getEdition(id);
  if (!row) notFound();
  const [{ prev, next }, states] = await Promise.all([
    getAdjacent(row.date, row.id),
    statesForEdition((row.data.items ?? []).map((it) => it.id)),
  ]);
  return <Edition digest={row.data} number={row.number} prev={prev} next={next} states={states} />;
}
