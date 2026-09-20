# PRD — Personal AI/Engineering Digest

**Status:** v1 spec, ready to build
**Owner:** Tiffany
**Intended reader:** a Claude instance (Cowork session) building this from scratch

---

## 1. The problem

I fell behind on AI over the last several months and stopped following it, because the volume made it feel pointless to try. Now the gap feels large enough that catching up is intimidating, which makes me avoid it further.

I already subscribe to plenty of sources. **I read none of them.** So this is not a distribution problem — adding another feed I have to open would fail the same way. The problem is that nothing currently tells me *what actually changed that affects how I work*, in a form short enough that I'll finish it.

**Success looks like:** I open a thing for 60 seconds most weekdays, I know the two or three things that moved, and I know exactly what — if anything — I should change. Once a week I spend 15–20 minutes going deeper on one concept and confirm I actually understood it.

**Failure looks like:** it becomes another inbox with an unread count.

---

## 2. Non-goals

- Not comprehensive coverage. Missing things is acceptable and expected.
- Not a news reader. No infinite scroll, no archive browsing as a primary surface.
- Not a bookmarking tool. See §6 — bookmarks are explicitly rejected.
- Not multi-user. One person, my own account.
- Not real-time. Daily granularity is sufficient; nothing here is urgent.

---

## 3. Architecture

Two separate systems. Keep them separate — the coupling between them is one JSON file.

### 3.1 Pipeline (Cowork recurring task)

A scheduled Claude task that does the research and writes a digest file. This must be a scheduled task, not an app: a browser app cannot run on a schedule and cannot read most of these feeds directly.

- **Daily run:** weekday mornings. Produces a `daily` digest.
- **Weekly run:** Sunday. Produces a `weekly` digest that includes the quiz and the task.
- **Output:** one JSON file per digest, written to a known folder. Schema in §5.
- The pipeline reads the previous N digests before writing a new one, so it can apply carry-forward (§6) and avoid repeating items.

### 3.2 Reader (mobile web app)

Renders whatever the pipeline produced. Holds no content logic — it does not decide what's important, it only displays and records interaction state.

- Mobile-first. Assume a phone in one hand, ~380px wide, possibly on the subway.
- Loads digests from storage; persists interaction state (§6) back to storage.
- Renders inline SVG diagrams that arrive as strings in the digest.

---

## 4. Sources

Two tiers. The tier determines the bar for inclusion, not the depth of coverage.

### Tier 1 — always read, always eligible

Roughly 8 sources. A single mention here is enough to make the digest.

- Anthropic blog, engineering blog, and news
- Anthropic docs changelog (especially prompting guidance, Claude Code, agent patterns)
- Model release announcements from the major labs
- 3–5 individual practitioners whose posts I'd read anyway (to be named at build time — see §9)

### Tier 2 — convergence-gated

Everything else: newsletters, X, Bluesky, Threads, YouTube, Hacker News, arXiv, company blogs.

**Inclusion rule:** an item from Tier 2 only enters a digest if **three or more independent sources** reference the same thing within a rolling 7-day window. Reposts, quote-tweets, and syndicated copies of the same original count as one source.

The point of this rule is that convergence does the filtering rather than a judgment call about what seems interesting. It also means I get things roughly a week late, which is fine — nothing here needs to be same-day.

---

## 5. Digest schema

This is the contract between the two systems. Lock it before building either side.

```json
{
  "id": "2026-09-07-daily",
  "type": "daily",
  "date": "2026-09-07",
  "items": [ /* Item */ ],
  "quiz": null,
  "task": null
}
```

### Item

```json
{
  "id": "claude-md-import-syntax",
  "headline": "Under 12 words, plain language, no hype verbs",
  "why_it_matters": "1–2 sentences. Written for me specifically, not generically.",
  "topic": "prompting | models | agents | tooling | research | industry",
  "tier": 1,
  "convergence": 4,
  "sources": [
    { "name": "Anthropic docs", "url": "https://...", "date": "2026-09-05" }
  ],
  "action": { /* Action */ },
  "diagram": null,
  "quiz_worthy": true,
  "first_seen": "2026-09-05-daily",
  "carry_count": 0,
  "mastery": "unseen"
}
```

### Action — exactly one of three kinds

Every item ends in an action. No item is action-free; "nothing to do" is itself an action.

```json
{ "kind": "none" }
```

```json
{
  "kind": "change",
  "target": "CLAUDE.md",
  "steps": [
    "Replace the `## Context` heading with `@./context/`",
    "Delete lines 40–52 — they're now inherited"
  ],
  "before": "optional code block",
  "after": "optional code block",
  "est_minutes": 5
}
```

```json
{
  "kind": "read",
  "url": "https://...",
  "est_minutes": 15,
  "highlights": [
    "3–5 bullets extracting the actual substance",
    "Written so that if I never click through, I still got the idea"
  ],
  "why_read_anyway": "One sentence on what the full piece has that the highlights can't carry."
}
```

The `read` kind is deliberately awkward to justify. If the highlights fully cover it, use `kind: "none"` and just include the highlights in `why_it_matters`. Only recommend reading when there's genuine additional value in the original.

### Diagram

When a concept is spatial, sequential, or structural, the pipeline generates an inline SVG and stores it as a string.

```json
{
  "diagram": {
    "alt": "Text description for when SVG fails to render",
    "svg": "<svg viewBox=\"0 0 380 240\">...</svg>"
  }
}
```

Constraints: `viewBox` width 380 or less (phone). No external fonts, no external images, no scripts. Use `currentColor` or CSS variables so it works in dark mode.

---

## 6. Carry-forward and mastery (replaces bookmarking)

**No bookmark feature.** A bookmark is a promise to future-me that future-me won't keep, and the list of them becomes its own source of guilt. Instead the digest itself remembers.

Each item has a `mastery` state:

| State | Meaning |
|---|---|
| `unseen` | Never rendered to me |
| `seen` | I opened the digest containing it |
| `acted` | I tapped "done" on its action, or dismissed it as not relevant |
| `verified` | I answered a quiz question about it correctly, or completed the related task |

**Carry-forward rule:** at each daily run, any Tier 1 item still at `seen` or below is re-included in the new digest with `carry_count` incremented. After **3 carries** it's archived silently and never resurfaces. Tier 2 items do not carry forward at all — if I missed it, convergence will bring it back if it mattered.

Carried items render visually distinct and sort below new items. They do not count against the three-item daily cap.

**Dismissal is a first-class action.** A "not relevant to me" tap moves an item to `acted` and feeds a running list the pipeline reads before the next run, so my dismissals shape future filtering.

---

## 7. The daily digest

Hard constraints. These are the whole product; if they slip, it fails the way everything else failed.

- **Maximum 3 new items.** Not "usually 3." If there are five good ones, four get held for tomorrow or rolled into the weekly.
- **Readable in 60 seconds.** `headline` + `why_it_matters` + action label should fit one phone screen per item.
- **No diagrams in the daily.** Diagrams go in the weekly. The daily is text and one tap per item.
- **If nothing happened, say so.** A digest reading "Quiet day — nothing needs your attention" is a valid and valuable output. Do not manufacture items to fill the slot.

---

## 8. The weekly digest

Sunday. Budget: 15–20 minutes. Three parts.

### 8.1 The week in one diagram

A single SVG that shows how the week's items relate — or, if they don't relate, the one concept that mattered most, explained visually.

### 8.2 The quiz

- 5 questions, drawn from items where `quiz_worthy: true`, weighted toward Tier 1 and toward items I marked `acted` but not `verified`.
- **Test concepts, not news trivia.** "Which model was released Tuesday" is a bad question. "You have a 40k-token context and three tools — where does the tool spec go and why" is a good one.
- Mix of multiple-choice and short answer. Short answers are graded by a Claude call with the source material in context, and the grading explains *why*, not just right/wrong.
- A correct answer moves the underlying item to `verified`. A wrong one resets it to `seen`, which puts it back in carry-forward.
- No score history, no streaks, no gamification. The quiz exists to find gaps, not to be a game.

### 8.3 The task

One hands-on task per week, 20–40 minutes, for the concept best learned by doing rather than reading.

- Concrete and finishable in one sitting: "restructure your CLAUDE.md to use imports, then diff the token count before and after."
- Produces something I keep — a file, a working script, a measurement.
- Marking it complete moves the related items to `verified`.

---

## 9. Open decisions — for the build session, not the spec

Leave these to the person building it, in conversation with me:

1. **The Tier 1 practitioner list.** Needs my input; I'll name them during the build.
2. **All visual design.** Typography, color, layout, dark mode. Cheap to iterate once it's on my phone.
3. **How digests get to my phone.** Options: reader app pulls from a synced folder, pipeline posts a link, pipeline emails it. Pick whatever's simplest given how the Cowork task is set up.
4. **Whether the reader is a browser app or just a rendered HTML file per digest.** The second is much simpler and might be enough — the interaction state (§6) is the only thing forcing a real app, and that could live in the pipeline instead.
5. **Weekday-only vs 7-day daily runs.** Start weekday-only.

---

## 10. Build order

1. **Source list + convergence logic.** Write the Tier 1 list and a prompt that can run one daily pass by hand. Do this before any code.
2. **One daily digest, generated manually.** Read it on my phone. If it's not something I'd open again tomorrow, stop and fix that before automating.
3. **Schedule the daily task.** Run it for a week without a reader — plain rendered HTML is fine.
4. **Carry-forward + mastery.** Only after there's a week of real data to carry forward.
5. **Weekly digest, diagram, quiz, task.**
6. **The reader app**, if §9.4 concludes it's still needed.

The order is deliberate: step 2 is the kill point. Everything after it is only worth building if the digest itself is good, and the digest being good is entirely a prompting problem, not an engineering one.

---

## 11. How I'll know it worked

- I open the daily on most weekdays without a reminder.
- The carry-forward list stays short, meaning I'm actually acting on things.
- I make at least one real change to how I work per month because of something in here.
- I stop feeling like AI is a thing happening without me.
