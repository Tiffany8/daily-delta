// "How it works" — the /admin tab that explains the system (her ask: in the
// app, not a doc to send). Two diagrams drawn tall and narrow so they read on
// a phone; colours are the reader's own tokens, so light and dark both work.
// Facts here mirror PRD.md and BUILD.md — keep them in step when either moves.

type Stage = { name: string; lines: string[]; model?: boolean; phase?: string; weekly?: boolean };

const STAGES: Stage[] = [
  { phase: "Extract", name: "Fetch", lines: ["~48 sources in parallel, a step each", "RSS, sitemaps, HN, arXiv, HF, YouTube, X"] },
  { name: "Extract", model: true, lines: ["Haiku 5.5 turns pages into dated candidates", "stops the run if most extracts fail"] },
  { phase: "Transform", name: "Carry", lines: ["code picks up to 4 unfinished items", "for Still open"] },
  { name: "Build context", lines: ["candidates, last 8 editions, skills map,", "held items, instructions, thumbs*"] },
  { name: "Select + write", model: true, lines: ["Opus 5.5, thinking streamed", "120 s of silence = hung; 720 s = too slow"] },
  { name: "Validate", lines: ["schema, content rules, URLs were fetched", "fails: errors back to the model, up to 2x"] },
  { name: "Weekly pass", model: true, weekly: true, lines: ["Sundays: diagram, 5-question quiz, task", "answer positions shuffled in code"] },
  { phase: "Load", name: "Assemble", lines: ["new + carried items, source-health note,", "thumbnails embedded"] },
  { name: "Save", lines: ["digests, item_state, concepts"] },
  { name: "Notify", lines: ["one push with the top headline"] },
  { name: "Record", lines: ["runs: status, cost, structured audit log"] },
];

const W = 380;
const BX = 16;
const BW = 312; // leaves a right gutter for the retry loop
const PAD = 12;

function PipelineDiagram() {
  // lay out top to bottom: a phase label adds a row above its first box
  let y = 8;
  const placed = STAGES.map((s) => {
    const phaseY = s.phase ? y + 14 : null;
    if (s.phase) y += 26;
    const h = 24 + s.lines.length * 16;
    const at = { ...s, y, h, phaseY };
    y += h + 22;
    return at;
  });
  const H = y - 22 + 40;
  const sel = placed.find((p) => p.name === "Select + write")!;
  const val = placed.find((p) => p.name === "Validate")!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The pipeline, stage by stage" className="how-svg how-tall">
      <defs>
        <marker id="hw-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--muted)" />
        </marker>
      </defs>
      {placed.map((p, i) => {
        const next = placed.at(i + 1);
        return (
          <g key={p.name}>
            {p.phaseY != null && (
              <text x={BX} y={p.phaseY} className="how-phase">
                {p.phase}
              </text>
            )}
            <rect
              x={BX}
              y={p.y}
              width={BW}
              height={p.h}
              rx="8"
              fill={p.model ? "var(--accent-soft)" : "var(--card)"}
              stroke={p.model ? "var(--accent)" : "var(--rule)"}
              strokeWidth={p.model ? 1.6 : 1.2}
              strokeDasharray={p.weekly ? "5 4" : undefined}
            />
            <text x={BX + PAD} y={p.y + 20} className="how-name">
              {p.name}
            </text>
            {p.lines.map((l, j) => (
              <text key={j} x={BX + PAD} y={p.y + 36 + j * 16} className="how-line">
                {l}
              </text>
            ))}
            {next && (
              <path
                d={`M${BX + BW / 2} ${p.y + p.h}V${next.y - 2}`}
                stroke="var(--muted)"
                strokeWidth="1.2"
                fill="none"
                markerEnd="url(#hw-arrow)"
              />
            )}
          </g>
        );
      })}
      {/* validation failure loops back to select+write */}
      <path
        d={`M${BX + BW} ${val.y + val.h / 2}H${W - 14}V${sel.y + sel.h / 2}H${BX + BW + 2}`}
        stroke="var(--accent)"
        strokeWidth="1.2"
        fill="none"
        markerEnd="url(#hw-arrow)"
      />
      <text x={BX} y={H - 18} className="how-line">
        Clay = model call · dashed = Sundays · rest is code
      </text>
      <text x={BX} y={H - 2} className="how-line">
        * withheld every other weekday (exploration days)
      </text>
    </svg>
  );
}

// Laptop version: three columns, Extract → Transform → Load, left to right.
function PipelineDiagramWide() {
  const CW = 300, GAP = 30, X0 = 16, Y0 = 34;
  const colX = [X0, X0 + CW + GAP, X0 + 2 * (CW + GAP)];
  const groups: { phase: string; stages: Stage[] }[] = [];
  for (const st of STAGES) {
    if (st.phase) groups.push({ phase: st.phase, stages: [] });
    groups.at(-1)!.stages.push(st);
  }
  type P = Stage & { x: number; y: number; h: number };
  const cols: P[][] = groups.map((g, ci) => {
    let y = Y0;
    return g.stages.map((st) => {
      const h = 24 + st.lines.length * 16;
      const at = { ...st, x: colX.at(ci)!, y, h };
      y += h + 22;
      return at;
    });
  });
  const all = cols.flat();
  const H = Math.max(...all.map((p) => p.y + p.h)) + 46;
  const W = colX.at(2)! + CW + 16;
  const find = (n: string) => all.find((p) => p.name === n)!;
  const ext = find("Extract"), carry = find("Carry"), sel = find("Select + write"), val = find("Validate");
  const wk = find("Weekly pass"), asm = find("Assemble");
  const mid = (p: P) => p.y + p.h / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The pipeline: extract, transform, load" className="how-svg how-wide">
      <defs>
        <marker id="hww-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--muted)" />
        </marker>
      </defs>
      {groups.map((g, ci) => (
        <text key={g.phase} x={colX.at(ci)} y={18} className="how-phase">
          {g.phase}
        </text>
      ))}
      {cols.map((col) =>
        col.map((p, i) => {
          const next = col.at(i + 1);
          return (
            <g key={p.name}>
              <rect
                x={p.x}
                y={p.y}
                width={CW}
                height={p.h}
                rx="8"
                fill={p.model ? "var(--accent-soft)" : "var(--card)"}
                stroke={p.model ? "var(--accent)" : "var(--rule)"}
                strokeWidth={p.model ? 1.6 : 1.2}
                strokeDasharray={p.weekly ? "5 4" : undefined}
              />
              <text x={p.x + PAD} y={p.y + 20} className="how-name">
                {p.name}
              </text>
              {p.lines.map((l, j) => (
                <text key={j} x={p.x + PAD} y={p.y + 36 + j * 16} className="how-line">
                  {l}
                </text>
              ))}
              {next && (
                <path d={`M${p.x + CW / 2} ${p.y + p.h}V${next.y - 2}`} stroke="var(--muted)" strokeWidth="1.2" fill="none" markerEnd="url(#hww-arrow)" />
              )}
            </g>
          );
        })
      )}
      {/* extract → transform, transform → load */}
      <path d={`M${ext.x + CW} ${mid(ext)}H${ext.x + CW + 12}V${mid(carry)}H${carry.x - 2}`} stroke="var(--muted)" strokeWidth="1.2" fill="none" markerEnd="url(#hww-arrow)" />
      <path d={`M${wk.x + CW} ${mid(wk)}H${wk.x + CW + 15}V${mid(asm)}H${asm.x - 2}`} stroke="var(--muted)" strokeWidth="1.2" fill="none" markerEnd="url(#hww-arrow)" />
      {/* validation failure loops back to select+write, on the column's left */}
      <path d={`M${val.x} ${mid(val)}H${val.x - 14}V${mid(sel)}H${sel.x - 2}`} stroke="var(--accent)" strokeWidth="1.2" fill="none" markerEnd="url(#hww-arrow)" />
      <text x={X0} y={H - 20} className="how-line">
        Clay = a model call · dashed = Sundays only · everything else is code
      </text>
      <text x={X0} y={H - 4} className="how-line">
        * thumbs are withheld every other weekday (exploration days)
      </text>
    </svg>
  );
}

// Laptop version of the loop: one row across, the feedback underneath.
function LoopDiagramWide() {
  const box = (x: number, y: number, w: number, name: string, a: string, b: string, main = false) => (
    <g>
      <rect x={x} y={y} width={w} height={62} rx="8" fill={main ? "var(--accent-soft)" : "var(--card)"} stroke={main ? "var(--accent)" : "var(--rule)"} strokeWidth={main ? 1.6 : 1.2} />
      <text x={x + PAD} y={y + 20} className="how-name">{name}</text>
      <text x={x + PAD} y={y + 36} className="how-line">{a}</text>
      <text x={x + PAD} y={y + 52} className="how-line">{b}</text>
    </g>
  );
  const arrow = (d: string, accent = false) => (
    <path d={d} stroke={accent ? "var(--accent)" : "var(--muted)"} strokeWidth="1.2" fill="none" markerEnd="url(#lw-arrow)" />
  );
  return (
    <svg viewBox="0 0 960 236" role="img" aria-label="Every tap flows back into the next run" className="how-svg how-wide">
      <defs>
        <marker id="lw-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--muted)" />
        </marker>
      </defs>
      {box(16, 16, 210, "Sources", "~48 feeds and sites", "fetched 6:30am ET, weekdays")}
      {arrow("M226 47H258")}
      {box(260, 16, 210, "Pipeline", "extract, select, write, validate", "the only part that calls models", true)}
      {arrow("M470 47H502")}
      {box(504, 16, 210, "Edition", "three new items + Still open", "Sundays: quiz and task")}
      {arrow("M714 47H746")}
      {box(748, 16, 196, "Reader app", "thumbs + reason, Done,", "quiz answers")}
      {arrow("M846 78V158")}
      <text x="856" y="122" className="how-line">every tap</text>
      {box(504, 160, 440, "What Diff learns", "reading state, thumbs, skills map", "seen, acted, proven, missed")}
      {arrow("M504 191H400V80", true)}
      <text x="410" y="122" className="how-line">ranks picks, aims the quiz</text>
      {box(16, 160, 230, "Instructions", "prompt, sources, profile", "draft, preview, commit")}
      {arrow("M246 191H300V80")}
    </svg>
  );
}

function LoopDiagram() {
  // the whole system at a glance, stacked for a phone: four boxes down, the
  // feedback path back up the right side, instructions in from the left
  const box = (y: number, name: string, a: string, b: string, main = false, x = 64, w = 252) => (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={62}
        rx="8"
        fill={main ? "var(--accent-soft)" : "var(--card)"}
        stroke={main ? "var(--accent)" : "var(--rule)"}
        strokeWidth={main ? 1.6 : 1.2}
      />
      <text x={x + PAD} y={y + 20} className="how-name">
        {name}
      </text>
      <text x={x + PAD} y={y + 36} className="how-line">
        {a}
      </text>
      <text x={x + PAD} y={y + 52} className="how-line">
        {b}
      </text>
    </g>
  );
  const arrow = (d: string, accent = false) => (
    <path d={d} stroke={accent ? "var(--accent)" : "var(--muted)"} strokeWidth="1.2" fill="none" markerEnd="url(#lp-arrow)" />
  );
  return (
    <svg viewBox="0 0 380 520" role="img" aria-label="Every tap flows back into the next run" className="how-svg how-tall">
      <defs>
        <marker id="lp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--muted)" />
        </marker>
      </defs>
      {box(8, "Sources", "~48 feeds and sites", "fetched 6:30am ET, weekdays")}
      {arrow("M190 70V90")}
      {box(92, "Pipeline", "extract, select, write, validate", "the only part that calls models", true)}
      {arrow("M190 154V174")}
      {box(176, "Edition", "three new items + Still open", "Sundays: quiz and task")}
      {arrow("M190 238V258")}
      {box(260, "Reader app", "thumbs + reason, Done,", "quiz answers")}
      {arrow("M190 322V342")}
      {box(344, "What Diff learns", "reading state, thumbs, skills map", "seen, acted, proven, missed")}
      {/* feedback back up the right edge into the pipeline */}
      {arrow("M316 375H352V123H318", true)}
      <text x="340" y="250" className="how-line" textAnchor="middle" transform="rotate(-90 340 250)">
        ranks picks, aims the quiz
      </text>
      {/* instructions in from the left */}
      {box(440, "Instructions", "prompt, sources, profile", "draft, preview, commit", false, 64, 252)}
      {arrow("M64 471H30V123H62")}
    </svg>
  );
}

export function HowItWorks() {
  return (
    <div className="how">
      <p className="how-lede">
        A scheduled pipeline reads about 48 sources each weekday at 6:30am Eastern, picks the three things that moved, and
        publishes them here. Every tap you make flows back into what tomorrow&rsquo;s run selects and what Sunday&rsquo;s
        quiz asks.
      </p>

      <h2 className="how-h">At a glance</h2>
      <LoopDiagram />
      <LoopDiagramWide />

      <h2 className="how-h">The pipeline, stage by stage</h2>
      <p className="how-p">
        Ordinary code that calls models at fixed points — no model ever decides which step runs next, so every run takes
        the same path and fails in the same places. Each stage is its own retried step on Inngest.
      </p>
      <PipelineDiagram />
      <PipelineDiagramWide />

      <h2 className="how-h">Why it isn&rsquo;t an agent</h2>
      <p className="how-p">The whole design fits in one line: ordinary code, models at fixed points, and every tap read back.</p>
      <p className="how-p">
        <strong>Ordinary code.</strong> A normal program runs the same steps in the same order every morning: fetch the
        sources, pull out what&rsquo;s new, choose and write, check, save, send the nudge. No model decides what happens
        next.
      </p>
      <p className="how-p">
        <strong>Models at fixed points.</strong> A model is called at three known steps, each with one job: a fast model
        pulls items out of each source, a strong model chooses and writes the edition, a mid-size model grades quiz
        answers. Code checks every answer before it&rsquo;s used; an edition that doesn&rsquo;t match the format gets one
        retry.
      </p>
      <p className="how-p">
        <strong>Every tap read back.</strong> Your thumbs, ✓, Keep and quiz answers are saved, and the next run reads
        them. That&rsquo;s all the learning is: better input on the next run, which you can see and undo. Nothing is
        retrained.
      </p>
      <p className="how-p">The model decides what&rsquo;s worth reading. The code decides what happens next.</p>

      <h2 className="how-h">What changed from v1</h2>
      <p className="how-p">
        v1 ran for two weeks as an AI agent: a scheduled Claude session, handed the instructions and a set of tools, that
        worked through the morning&rsquo;s job on its own. The writing was good. Getting it to arrive wasn&rsquo;t.
      </p>
      <table className="how-table how-compare">
        <thead>
          <tr>
            <th></th>
            <th>v1 — an agent</th>
            <th>Diff — a workflow</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Who picks the next step</td>
            <td>The model</td>
            <td>The code</td>
          </tr>
          <tr>
            <td>Fetching sources</td>
            <td>Tool calls the agent made, each needing permission</td>
            <td>Plain code: no model, no permissions</td>
          </tr>
          <tr>
            <td>When something goes wrong</td>
            <td>The run waited for someone to tap Allow, and hung. Four of its last five runs stalled</td>
            <td>Each step retries on its own, and a failure names the step</td>
          </tr>
          <tr>
            <td>Your feedback</td>
            <td>A tap couldn&rsquo;t reach the next run</td>
            <td>Every tap is saved and read by the next run</td>
          </tr>
          <tr>
            <td>Where you read it</td>
            <td>A republished web page</td>
            <td>An installable app with a morning nudge and offline reading</td>
          </tr>
        </tbody>
      </table>
      <p className="how-p">
        What stayed: the content rules. v1 proved the digest was worth opening, and its two weeks of real editions are
        where Diff&rsquo;s rules come from.
      </p>
      <p className="how-p">
        The rule of thumb: use an agent when the path can&rsquo;t be known in advance. Diff&rsquo;s path is the same every
        morning, so letting a model choose it only adds ways to fail.
      </p>

      <h2 className="how-h">What each tap changes</h2>
      <p className="how-p">Feedback ranks; it never excludes. There is no downvote and no dismiss.</p>
      <table className="how-table">
        <thead>
          <tr>
            <th>Signal</th>
            <th>What it changes later</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Thumbs up + reason</td>
            <td>
              Select sees your last 40. Useful = more of that kind; interesting = widen to adjacent debates; well made =
              presentation, not topic.
            </td>
          </tr>
          <tr>
            <td>Done ✓</td>
            <td>The item stops appearing in Still open. Handled, not rated.</td>
          </tr>
          <tr>
            <td>Seen</td>
            <td>The concept moves from &ldquo;no signal&rdquo; to &ldquo;seen&rdquo; in the skills map.</td>
          </tr>
          <tr>
            <td>Quiz answer</td>
            <td>Right = proven, re-checked in 7 → 14 → 30 → 60 days. Wrong = back into the dailies and the next quiz.</td>
          </tr>
          <tr>
            <td>Weekly task</td>
            <td>Proves every concept it covers.</td>
          </tr>
        </tbody>
      </table>
      <p className="how-p">
        Two guards keep feedback from narrowing what you see: every other weekday the pipeline gets no thumbs at all, and
        silence never counts as rejection.
      </p>

      <h2 className="how-h">Reliability, from production</h2>
      <table className="how-table">
        <thead>
          <tr>
            <th>Failure</th>
            <th>Fix</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>4 of 18 runs published nothing — the model thought silently for minutes, indistinguishable from a hang</td>
            <td>Stream its thinking; 120 s of silence = hung, a separate 720 s cap = slow</td>
          </tr>
          <tr>
            <td>Saved-for-Sunday items lost when a Sunday failed</td>
            <td>Look back to the last weekly that actually published</td>
          </tr>
          <tr>
            <td>Every X post rejected for having no date</td>
            <td>Decode the date from the post&rsquo;s ID</td>
          </tr>
          <tr>
            <td>The audit log grew 4× in three weeks</td>
            <td>Structure it; only standing issues carry forward</td>
          </tr>
          <tr>
            <td>A deploy failed fetching Google Fonts</td>
            <td>Bundle the fonts</td>
          </tr>
        </tbody>
      </table>

      <h2 className="how-h">Changing the instructions</h2>
      <p className="how-p">
        Edits are drafts — the 6:30 run never sees them. A preview runs every real stage with the drafts and publishes
        nothing. Commit writes git first, then the live copy, and refuses if the repo moved underneath it. Live and git
        never drift.
      </p>
    </div>
  );
}
