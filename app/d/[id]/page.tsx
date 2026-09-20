import { notFound } from "next/navigation";
import { Edition } from "@/components/Edition";
import { getEdition, getAdjacent } from "@/lib/queries";

export const dynamic = "force-dynamic";

// any edition, with prev/next (PRD §9.1)
export default async function EditionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await getEdition(id);
  if (!row) notFound();
  const { prev, next } = await getAdjacent(row.date, row.id);
  return <Edition digest={row.data} number={row.number} prev={prev} next={next} />;
}
