import type { ReactNode } from "react";
import type { Digest, Item, Action } from "@/lib/digest";
import { ThemeToggle } from "@/components/ThemeToggle";
import { DoneButton, SeenMarker, StillOpenCount, StillOpenDone, ThumbControls } from "@/components/ItemControls";
import { Quiz, TaskDone } from "@/components/Quiz";
import type { ItemState } from "@/lib/state";

// One renderer with variants per section (PRD §13.4) — v1's single function
// with branches got unwieldy, so each piece is its own small component, but
// there is one Item component, not one per tag.

const WEEKDAY_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

function editionDate(date: string): string {
  return WEEKDAY_FMT.format(new Date(`${date}T00:00:00Z`));
}

// **bold** and `code` — the only markdown shipped[] lines use.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  });
}

// The writing leads with significance (§4.3); the layout should show it. The
// first sentence is set at full strength so a skim reads just the leads.
// Conservative split: a sentence end followed by a capital, and a lead long
// enough that "$1.70" or "U.S." can't cut it short.
function splitLead(text: string): [string, string] {
  const m = text.match(/^(.{40,}?[.!?])\s+(?=[A-Z"“'(])/);
  return m ? [m[1], text.slice(m[0].length)] : [text, ""];
}

// Shipped lines sometimes arrive with a raw markdown list squeezed into one
// line ("model: - 501B parameters - 23B active …"). Only when it clearly is
// one (two or more " - " markers) does it become a "; " run.
function unlist(text: string): string {
  return (text.match(/\s-\s/g) ?? []).length >= 2
    ? text.replace(/:\s*-\s+/, ": ").replace(/\s+-\s+/g, "; ")
    : text;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function ActionRow({ action }: { action: Action }) {
  if (!action || action.kind === "none") return null;
  if (action.kind === "change") {
    return (
      <details className="action-steps">
        <summary>
          <span className="action-row change">
            <span className="label">
              <span className="action-mark" aria-hidden="true">▸</span>
              Do it — {action.steps.length} step{action.steps.length === 1 ? "" : "s"} in {action.target}
            </span>
            {action.est_minutes != null && <span className="est">{action.est_minutes} min</span>}
          </span>
        </summary>
        <ol className="steps-list">
          {action.steps.map((s, i) => (
            <li key={i}>{inline(s)}</li>
          ))}
        </ol>
      </details>
    );
  }
  // read and do-it share one look (her review: two colour schemes for one
  // shape read as a styling mistake); the mark says which kind it is
  return (
    <details className="action-steps">
      <summary>
        <span className="action-row read">
          <span className="label">
            <span className="action-mark" aria-hidden="true">↗</span>
            Read — {hostOf(action.url)}
          </span>
          {action.est_minutes != null && <span className="est">{action.est_minutes} min</span>}
        </span>
      </summary>
      <ul className="highlights">
        {action.highlights.map((h, i) => (
          <li key={i}>{inline(h)}</li>
        ))}
      </ul>
      {action.why_read_anyway && (
        <p className="why-read">
          Why read anyway — {action.why_read_anyway}{" "}
          <a href={action.url}>original ↗</a>
        </p>
      )}
    </details>
  );
}

function ItemBlock({
  item,
  weekly,
  state,
  inStillOpen = false,
}: {
  item: Item;
  weekly: boolean;
  state?: ItemState;
  /** inside a Still open row, whose own ✓ does the job */
  inStillOpen?: boolean;
}) {
  return (
    <article className="item" id={item.id}>
      <div className="item-tags">
        {/* tap a tag: every recent item with it (archive, filtered) */}
        <a className={`tag-chip tag-${item.tag}`} href={`/archive?tag=${item.tag}`} title={`All ${item.tag} items`}>
          {item.tag}
        </a>
        <span className="item-topic">{item.topic}</span>
        {state && !inStillOpen && <DoneButton id={item.id} initial={state} />}
      </div>
      <h2>{item.headline}</h2>
      {(() => {
        const [lead, rest] = splitLead(unlist(item.why_it_matters));
        return (
          <p className="why">
            <span className="lead">{inline(lead)}</span>
            {rest && <> {inline(rest)}</>}
          </p>
        );
      })()}
      {item.diagram && (
        <figure className="item-diagram">
          <div role="img" aria-label={item.diagram.alt} dangerouslySetInnerHTML={{ __html: item.diagram.svg }} />
          <figcaption className="caption">{inline(item.diagram.caption)}</figcaption>
        </figure>
      )}
      {item.media && (
        <a className="media-card" href={item.media.url}>
          {/* thumb is a data URI stored in the digest JSON */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.media.thumb} alt="" />
          <span className="media-meta">
            <span className="channel">{item.media.channel}</span>
            <span>{item.media.minutes} min video</span>
          </span>
        </a>
      )}
      {/* daily primers collapse to one tap away, protecting the 60-second read;
          weekly primers stay open (Patch 2) */}
      {item.primer && (
        <details className="primer" open={weekly}>
          <summary>{weekly ? `Primer — ${item.primer.term}` : `What’s ${item.primer.term}?`}</summary>
          {item.primer.text.map((p, i) => (
            <p key={i}>{inline(p)}</p>
          ))}
        </details>
      )}
      <ActionRow action={item.action} />
      {/* the item's last line: sources left, Done + thumb right in the same
          mono register — controls signed in only (state is passed exactly
          when there is someone to write it) */}
      <div className="item-foot">
        <p className="sources">
          via{" "}
          {item.sources.map((s, i) => (
            <span key={i}>
              {i > 0 && " · "}
              <a href={s.url}>{s.name.toLowerCase()}</a>
            </span>
          ))}
        </p>
        {state && <ThumbControls id={item.id} initial={state} />}
      </div>
    </article>
  );
}

function QuietDay() {
  return (
    <div className="quiet">
      <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" style={{ color: "var(--accent-line)" }}>
        <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="3 5" />
        <line x1="13" y1="20" x2="27" y2="20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <h2>Quiet day. Nothing needs your attention.</h2>
      <p>Nothing cleared the bar today. That isn&rsquo;t a failure — it&rsquo;s the filter doing its job instead of padding the page.</p>
    </div>
  );
}

function Weekly({ digest, interactive }: { digest: Digest; interactive: boolean }) {
  const d = digest.diagram;
  return (
    <>
      {d && (
        <div className="diagram-card">
          <div className="diagram-head">
            <span className="section-label">{d.mode === "concept" ? "One concept" : "The week"}</span>
            {d.concept && <span className="concept-name">{d.concept}</span>}
          </div>
          <div role="img" aria-label={d.alt} dangerouslySetInnerHTML={{ __html: d.svg }} />
          <p className="caption" dangerouslySetInnerHTML={{ __html: d.caption }} />
        </div>
      )}
      {/* signed in: the graded quiz; signed out: read-only with reveal */}
      {interactive && (digest.quiz ?? []).length > 0 && <Quiz digestId={digest.id} questions={digest.quiz!} />}
      {!interactive && (digest.quiz ?? []).length > 0 && (
        <div className="quiz-block">
          <span className="section-label">Check yourself</span>
          {digest.quiz!.map((q, i) => (
            <div key={i}>
              <p className="quiz-q">{q.prompt}</p>
              {q.type === "mc" && (
                <div className="quiz-options" style={{ marginTop: 10 }}>
                  {q.options!.map((o, j) => (
                    <span key={j} className="quiz-option">
                      {o}
                    </span>
                  ))}
                </div>
              )}
              <details className="quiz-answer" style={{ marginTop: 10 }}>
                <summary>Answer</summary>
                <div className="explanation">
                  {q.type === "mc" && typeof q.answer === "number" && (
                    <strong>{q.options![q.answer]}. </strong>
                  )}
                  {inline(q.explanation)}
                </div>
              </details>
            </div>
          ))}
        </div>
      )}
      {digest.task && (
        <div className="task-card">
          <div className="task-head">
            <span className="task-label">This week&rsquo;s task</span>
            <span className="task-est">{digest.task.est_minutes} min</span>
          </div>
          <h2>{digest.task.title}</h2>
          <ol>
            {digest.task.steps.map((s, i) => (
              <li key={i}>{inline(s)}</li>
            ))}
          </ol>
          {digest.task.keeps && <p className="keeps">Leaves behind: {digest.task.keeps}</p>}
          {interactive && <TaskDone verifies={digest.task.verifies ?? []} />}
        </div>
      )}
    </>
  );
}

export function Edition({
  digest,
  number,
  prev,
  next,
  states,
  preview = false,
}: {
  digest: Digest;
  number: number | null;
  prev: { id: string; date: string } | null;
  next: { id: string; date: string } | null;
  /** item_state by item id — present only when signed in */
  states?: Record<string, ItemState>;
  /** an /admin preview: no reader footer (it offered "Sign in" to a signed-in admin) */
  preview?: boolean;
}) {
  const items = digest.items ?? [];
  const fresh = items.filter((it) => (it.carry_count ?? 0) === 0);
  const carried = items
    .filter((it) => (it.carry_count ?? 0) > 0)
    .sort((a, b) => b.first_seen.localeCompare(a.first_seen)); // freshest first (§8)
  const actMinutes = fresh.reduce(
    (n, it) => n + (it.action?.kind === "change" ? it.action.est_minutes ?? 0 : 0),
    0
  );
  const isWeekly = digest.type === "weekly";

  const meta = isWeekly
    ? [
        `${fresh.length} items`,
        digest.diagram ? "1 diagram" : null,
        digest.quiz?.length ? `${digest.quiz.length} questions` : null,
        digest.task ? "1 task" : null,
      ]
    : [
        fresh.length ? `${fresh.length} new` : "Nothing new",
        carried.length ? <StillOpenCount key="so" initial={carried.length} suffix=" still open" /> : null,
        fresh.length ? "~60 s" : null,
        actMinutes ? `${actMinutes} min if you act` : null,
      ];

  return (
    <div className="frame edition">
      <header>
        <div className="masthead">
          <span className="wordmark">{isWeekly ? "Diff · Weekly" : "Diff"}</span>
          {number != null && <span className="number">No. {String(number).padStart(3, "0")}</span>}
        </div>
        <h1 className="date">{editionDate(digest.date)}</h1>
        <p className="meta-line">
          {meta.filter(Boolean).map((m, i) => (
            <span key={i}>
              {i > 0 && " · "}
              {m}
            </span>
          ))}
        </p>
        <div className="head-rule" />
      </header>

      {/* Laptops get two columns (her call): the items keep a reading-width
          column, and what surrounds them — Still open, Also shipped, Held,
          the run note — moves to a rail. Phones stack the same order. */}
      <div className="edition-grid">
        <div className="edition-main">
          {!isWeekly && fresh.length === 0 && <QuietDay />}
          <main>
            {(isWeekly ? items : fresh).map((it) => (
              <ItemBlock key={it.id} item={it} weekly={isWeekly} state={states?.[it.id]} />
            ))}
          </main>

          {/* items first, then the synthesis of them — diagram, quiz, task (PRD §4.6 order) */}
          {isWeekly && <Weekly digest={digest} interactive={!!states} />}
        </div>
        <aside className="edition-rail">
          {!isWeekly && carried.length > 0 && (
            <section className="carried">
              <span className="section-label">
                Still open · <StillOpenCount initial={carried.length} />
              </span>
              {/* each row opens in place to the full item — the digest carries the
                  whole item, and a title alone can't be read or followed (design/
                  today-light.html draws these as links) */}
              {carried.map((it) => (
                <details key={it.id} className="carried-item">
                  <summary className="carried-row">
                    <span className={`dot dot-${it.tag}`} />
                    <span className="headline">{it.headline}</span>
                    <span className="carry-n">×{it.carry_count}</span>
                    {states?.[it.id] && <StillOpenDone id={it.id} />}
                  </summary>
                  <ItemBlock item={it} weekly={false} state={states?.[it.id]} inStillOpen />
                </details>
              ))}
            </section>
          )}

          {(digest.shipped ?? []).length > 0 && (
            <section className="section">
              <span className="section-label">Also shipped</span>
              <ul className="shipped-list">
                {digest.shipped.map((s, i) => (
                  <li key={i} className="shipped-line">
                    {inline(unlist(s.line))}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(digest.held ?? []).length > 0 && (
            <section className="section">
              {/* a weekly's held items lost the 3–4-slot contest and wait for next week (§4.6);
                  a daily's are long-form deferred to Sunday (§4.5) */}
              <span className="section-label">{isWeekly ? "Saved for next week" : "Saved for Sunday"}</span>
              {digest.held.map((h) => (
                <p key={h.id} className="held-line">
                  {inline(h.note)}
                </p>
              ))}
            </section>
          )}

          {digest.footer_note && (
            <section className="section" style={{ borderBottom: "none" }}>
              <span className="section-label">Run note</span>
              <p className="run-note">{inline(digest.footer_note)}</p>
            </section>
          )}
        </aside>
      </div>

      {/* Phones: two deliberate rows — day-to-day nav + theme, then the site
          links — instead of one row that wrapped mid-way (her review). Nudge
          moved to Admin: set up once, not needed on every page. */}
      {!preview && <footer className="page-footer">
        <p className="note nav-links day-nav">
          {prev && <a href={`/d/${prev.id}`}>‹ {prev.date.slice(5)}</a>}
          {next && <a href={`/d/${next.id}`}>{next.date.slice(5)} ›</a>}
        </p>
        <p className="note nav-links site-nav">
          {isWeekly ? <a href="/">Today</a> : <a href="/weekly">Weekly</a>}
          <a href="/archive">Archive</a>
          <a href="/skills">Skills</a>
          <a href="/how">How it works</a>
          {states ? <a href="/admin">Admin</a> : <a href="/login">Sign in</a>}
        </p>
        <span className="footer-theme">
          <ThemeToggle />
        </span>
      </footer>}
      {states && (
        <SeenMarker ids={items.filter((it) => states[it.id]?.mastery === "unseen").map((it) => it.id)} />
      )}
    </div>
  );
}
