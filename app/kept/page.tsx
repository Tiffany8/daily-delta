import { getKeptItems } from "@/lib/queries";
import { isSignedIn } from "@/lib/auth";
import { KeptCard } from "@/components/KeptCard";
import { ThemeToggle } from "@/components/ThemeToggle";

export const dynamic = "force-dynamic";

// The Kept shelf (PRD §8.1): a shelf, not a queue. The only screen allowed to
// show a kept count, and it says it in words, not a badge.

const DAY_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export default async function KeptPage() {
  const [items, editable] = await Promise.all([getKeptItems(), isSignedIn()]);
  const n = items.length;
  const count = n <= 10 ? WORDS[n] : String(n);

  return (
    <div className="frame">
      <a className="back-link" href="/archive">
        ‹&nbsp; Archive
      </a>
      <h1 className="page-title">Kept</h1>
      <p className="kept-lede">
        {n === 0
          ? "Nothing kept yet. When something changes how you work, find it in the Archive, swipe it left (or hover, on a laptop) and tap Keep. It stays here for good, with a note on what it changed."
          : `${count} thing${n === 1 ? "" : "s"} you decided ${n === 1 ? "was" : "were"} worth finding again. Nothing here is waiting on you.`}
      </p>
      <div className="head-rule" />
      <div className="kept-list">
        {items.map((it) => (
          <KeptCard
            key={it.item_id}
            id={it.item_id}
            href={`/d/${it.edition_id}#${it.item_id}`}
            tag={it.tag}
            headline={it.headline}
            date={DAY_FMT.format(new Date(`${it.date}T00:00:00Z`))}
            note={it.kept_note}
            editable={editable}
          />
        ))}
      </div>
      <footer className="archive-foot">
        <p className="expiry-note">Kept items never expire.</p>
        <ThemeToggle />
      </footer>
    </div>
  );
}
