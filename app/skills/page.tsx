import { getConcepts, type ConceptRow, type ConceptState } from "@/lib/skills";
import { ThemeToggle } from "@/components/ThemeToggle";

export const dynamic = "force-dynamic";

// The skills map, as a view (BUILD step 7). Not a destination and not a
// scoreboard: it shows data the pipeline already keeps and reads — which
// concepts the quiz will check next, which no longer need a primer. No
// percentages, no totals to grow, no streak (PRD §4.6).

const TOPICS = ["agents", "prompting", "models", "tooling", "research", "industry"];
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const STATE_LABEL: Record<ConceptState, string> = {
  verified: "proven",
  missed: "missed",
  acted: "acted on",
  seen: "seen",
  // reading was only tracked from 2026-10-16 (sign-in); earlier items were
  // read, just never recorded — so this says what we know, not what she did
  unseen: "no signal yet",
};

function when(c: ConceptRow): string {
  if (c.state === "missed") return "the next quiz checks it again";
  if (c.state === "verified" && c.next_review_on)
    return c.due ? "due for a re-check" : `re-check ${DAY.format(new Date(`${c.next_review_on}T00:00:00Z`))}`;
  if (c.state === "acted") return "the quiz will check it";
  return "";
}

export default async function SkillsPage() {
  const concepts = await getConcepts();
  const byTopic = TOPICS.map((t) => ({ topic: t, rows: concepts.filter((c) => c.topic === t) })).filter(
    (g) => g.rows.length
  );
  const other = concepts.filter((c) => !c.topic || !TOPICS.includes(c.topic));
  if (other.length) byTopic.push({ topic: "other", rows: other });

  return (
    <div className="frame">
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      <h1 className="page-title">Skills</h1>
      <p className="kept-lede">
        The ideas Diff has taught, and where each one stands. The weekly quiz reads this: it checks what you&rsquo;ve
        acted on but not proven, re-asks what you missed, and returns to proven ideas on a widening interval.
      </p>
      <div className="head-rule" />
      {byTopic.map((g) => (
        <section key={g.topic} className="skill-topic">
          <p className="week-label">{g.topic}</p>
          {g.rows.map((c) => (
            <details key={c.id} className="skill-row">
              <summary>
                <span className={`skill-state ${c.state}`}>{STATE_LABEL[c.state]}</span>
                <span className="skill-name">{c.name}</span>
                <span className="skill-when">{when(c)}</span>
              </summary>
              <ul className="skill-items">
                {c.items.map((it) => (
                  <li key={it.id}>
                    <a href={`/d/${it.edition}#${it.id}`}>{it.headline}</a>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      ))}
      {concepts.length === 0 && (
        <div className="quiet">
          <h2>Nothing here yet.</h2>
          <p>Concepts appear as quiz-worthy items arrive.</p>
        </div>
      )}
      <footer className="archive-foot">
        <p className="expiry-note">Built from what you read, mark done, and answer on Sundays.</p>
        <ThemeToggle />
      </footer>
    </div>
  );
}
