# PRD — Diff (née Delta) v2

**Status:** ready to build
**Owner:** Tiffany
**Intended reader:** a Claude Code session building this from scratch in a new repo
**Supersedes:** the v1 PRD (Cowork scheduled task + Artifact page). v1 shipped and ran for two weeks. This document says what to keep, what to throw away, and why.

---

## 0. Read this first

v1 was not a failed experiment. It answered the only question that mattered — **is the digest itself good enough to open?** — and the answer was yes. Two weeks of real editions established the content rules in §4, and those rules are the most valuable thing in this document. They were arrived at through actual dissatisfaction with actual output. Do not re-derive them, do not "improve" them on first pass, and do not treat them as suggestions.

What failed was the **runtime**. v1 ran as a scheduled Claude session, which means an agent loop, which means tool-permission prompts, which means a run that silently hangs forever when nobody is there to tap Allow. Over the last five weekdays, four runs stalled in PENDING and one succeeded. A digest that arrives 80% of the time is worse than one that arrives never, because the missing ones cost a check, a disappointment, and a manual rebuild.

So v2 changes exactly one thing at the root: **the pipeline becomes ordinary code that runs on a schedule, with no agent loop and nothing to approve.** Models are called as APIs, not as a session. Everything else — the schema, the writing rules, the source tiers, the carry-forward design — carries over.

The second change is the reader. v1's reader was a republished Artifact page, which works but has no notification, no offline, no home-screen presence, and no way for a tap on "Done" to reach the pipeline. v2 makes it an installable PWA with a real database behind it.

---

## 1. The problem (unchanged from v1)

I fell behind on AI, and the volume made catching up feel pointless. I subscribe to plenty of sources and read none of them. Nothing tells me *what actually changed that affects how I work*, in a form short enough that I'll finish it.

**Success:** I open a thing for 60 seconds most weekdays, I know the two or three things that moved, and I know what — if anything — to change. Once a week I go deeper for 15–20 minutes and confirm I understood it.

**Failure:** it becomes another inbox with an unread count.

New in v2: **failure also means it doesn't show up.** Reliability is now a product requirement, not an implementation detail. Target is 20 of 20 weekday runs per month landing without intervention.

---

## 2. Non-goals

- Not comprehensive coverage. Missing things is expected.
- Not a news reader. No infinite scroll. The archive exists but is not a primary surface.
- Not a bookmarking tool — see §6. Bookmarks are explicitly rejected.
- Not multi-user. One reader, one account. Build for one; don't build a tenancy model.
- Not real-time. Daily granularity. Nothing here is urgent.
- **Not an agent.** The pipeline makes model API calls at fixed points in fixed code. If a design decision involves a model deciding *which tool to call next*, it is the wrong design for this project.
- Not a product. No landing page, no signup, no billing, no analytics beyond a run log.

---

## 3. Stack and why

All three services are already on Tiffany's account, so nothing new gets signed up for.

| Concern | Choice | Why |
|---|---|---|
| Scheduling + orchestration | **Inngest** | Cron trigger plus durable steps. Each fetch and each model call is a `step.run` with automatic retry and a dashboard that says exactly which step failed and what it returned. This is the direct fix for v1's silent hang: a failure is visible and retried instead of pending forever. |
| Database + storage + auth | **Supabase** | Postgres for digests and reading state, Row Level Security so the API surface stays trivial, Auth for the single login, Storage for diagram assets and (later) audio. |
| Hosting | **Vercel** | Next.js App Router. Already paying for it. Also hosts the Inngest serve endpoint. |
| Model access | **Vercel AI Gateway** | One key, one bill, `provider/model` strings, OpenAI-compatible. Lets the extract stage run on a cheap model and the select stage on a strong one without two vendor accounts. |
| X/Twitter (optional) | **xAI direct** | The `x_search` tool does not pass through the AI Gateway — verified against the gateway's model registry. Needs a direct `api.x.ai` call with Grok. Optional; without a key the step is skipped. |

**Function duration is not a constraint here.** Vercel functions with Fluid compute default to 300s and Pro allows up to 800s, and Inngest gives each step its own invocation. No single step needs more than a minute. Don't architect around a timeout that doesn't exist.

**Alternative considered:** Vercel Workflows would cover the durable-step need without a fourth service. Inngest wins on the dashboard and on already being set up. If the build session finds Inngest fighting the Next.js deployment, Workflows is an acceptable swap — the pipeline logic is the same either way.

---

## 4. Content rules — carried over, do not drift

These are the product. Everything in §5–§9 is plumbing that exists to deliver them.

### 4.1 Daily shape

- **Maximum 3 items.** Not "usually 3." If there are five good ones, two get held.
- **Readable in 60 seconds.** Headline + why-it-matters + action label fits one phone screen per item.
- **At most one diagram in the daily, only where it replaces prose** (Patch 2 — was "no diagrams"). It rides on its item (`item.diagram: { alt, caption, svg }`, no `mode`), and the test is: does the drawing let `why_it_matters` be a sentence shorter? A diagram that adds reading time doesn't qualify; most days have none. The top-level `diagram` stays `null` in a daily.
- **A quiet day is a valid output.** `items: []` rendering as "Quiet day — nothing needs your attention" is correct and valuable. Never manufacture.
- **Release news goes in `shipped[]`**, a compact strip below the items — not in a slot. Model launches, SDK changes, API deprecations. The exception: when the *idea* behind a release is the most interesting thing that day, it earns a slot.

### 4.2 Tags

Exactly one of five, and they describe **what kind of thing it is**, never whether there's homework:

- `shift` — the field moved
- `lesson` — a cautionary case
- `technique` — a practice to adopt
- `debate` — a serious argument worth holding
- `landscape` — who's new, what's being built, what's being adopted

Tags like "nothing to do" were tried in v1 and rejected. Tier numbers are pipeline plumbing and must not render.

> `landscape` is new in v2 and is the one tag that wasn't validated over two weeks of real editions. It exists because the other four all describe something that happened *to the practice*, and none of them fit "a company appeared" or "everyone is suddenly using this tool" — which §4.4 now says are legitimate reasons for a slot. If it turns out to be a junk drawer in practice, fold it back into `shift` and drop it.

### 4.2a What earns a slot

Two independent reasons, both first-class:

1. **Consequence** — it changes what she does.
2. **Currency** — she'd be behind without it: the discussion the field is having, a tool people are visibly adopting, a company or team that just appeared. The test is *if someone senior brought this up on Monday, would not knowing it be a gap?*

An item can qualify on currency alone, with nothing to do about it. The full filter lives in `SOURCES.md`; this is the part that must not drift. v1 ranked everything by "does this change what Tiffany does in Claude Code / Policy Assistant," and the result was a digest that read like a release-notes feed — correct, narrow, and not why anyone follows a field.

### 4.3 Writing

- `headline` — under 12 words. Plain. No "unveils", "game-changing", "supercharge". Hard-fail the digest above 14 words; warn at 12.
- `why_it_matters` — 2–3 sentences. Always first: **significance** — what larger shift this is part of, or what it reveals; the reader should understand why it's a big deal, not just that it happened. Then, **only when there's a real connection**: what it touches for Tiffany, drawn from `PROFILE.md` only. The personal hook is optional (Patch 2) — a currency item needs no tie-in, and forcing one produces the same hook every time. A significance sentence that stands alone is a complete `why_it_matters`.
- **At most one item per digest may name Policy Assistant** (Patch 2). It's the most concrete work fact in `PROFILE.md`, so the pull toward it is structural; the counterweight is structural too, same logic as the vendor cap. Enforced by the validator.
- **Never assert a fact about her code that isn't in PROFILE.md.** Use "if you…" or name the general practice. A wrong assumption about her work costs more trust than a vague statement. This rule came from v1 confidently describing Policy Assistant internals it had invented.
- **Interesting beats actionable.** An `action: none` item that changes how she sees the field belongs in the digest; a `change` item that's a routine version bump does not.
- `primer` — **a required judgment, not an optional field** (Patch 2). For every item the model first answers: *does this assume a concept she may not have?* (CoT monitoring, prompt caching mechanics, speculative decoding.) If yes, the primer is included: 3–4 short paragraphs — what it is, why it worked, what's changing, what the debate is. The yes/no per item is recorded in `run_log`, so omission is visible. Rendering: collapsed in the daily (a one-line "What's X?" that expands, protecting the 60-second read), open in the weekly.
- Actions: exactly one of `none` / `change` / `read`. Default to `none`. Use `change` only with concrete steps doable in one sitting. Use `read` only when the original carries something the highlights can't — and say what.
- `est` (change minutes) and `est_read` (watch/read minutes) are **separate fields**. v1 summed them and told her "33 min if you do the changes" on a day with no changes.
- `quiz_worthy: true` only for concepts, never for news.
- Every `sources[]` entry needs a real URL that was actually fetched, plus its publish date.

### 4.4 Source balance

This is the rule that took the most iteration. v1's first week was almost entirely Anthropic blog posts, which made it feel like a company newsletter.

- **Vendor cap: at most 2 of 3 slots from any one company's own channels.** Anthropic news, docs, and changelog count as one company. The third slot goes to a practitioner, a Tier 2 convergence, or stays empty.
- **Practitioner posts score on their own merits.** A Willison/Husain/Karpathy post about a non-Claude tool, an eval method, or a way of working is a full candidate, not a footnote.
- **Video is a first-class source.** A 5-minute explainer that changes how she'd build something beats a changelog entry. Video items carry a thumbnail card. Skip demos, listicles, and hour-plus streams unless the weekly wants them.
- **Tier 2 convergence is a mandatory step**, not a fallback when Tier 1 comes up short. v1 skipped it whenever Tier 1 produced three candidates, which is exactly how the vendor skew happened.

### 4.5 What may be held for Sunday

Only **long-form reads** — essays, papers, hour-plus videos, anything over ~10 minutes. The daily still mentions them in one line under `held[]` so she knows they exist.

Never hold a `shift` / `lesson` / `debate` item for Sunday because it "fits the weekly better." If it's the most interesting thing today, it runs today. The weekly gets *more* items, not the *interesting* ones.

### 4.6 Weekly shape

Sunday, 15–20 minute budget:

- **3–4 items** — new since Friday, plus anything the week's dailies raised that deserves longer treatment.
- **One diagram**, with an explicit `mode`:
  - `week` — the week's items genuinely share a structure (a loop, a boundary, a tradeoff) and one drawing shows how they relate. The caption must say the structure is a synthesis.
  - `concept` — the items don't relate, or one concept mattered more. Draw that concept and name it in `diagram.concept`.
  - Pick whichever is more honest. A forced "week" diagram is worse than a clean "concept" one. Skip entirely only if neither beats a sentence.
  - Constraints: inline SVG, `viewBox` width ≤ 380, `currentColor` only, no external fonts/images/scripts.
- **Five quiz questions** from `quiz_worthy` items across the week. **Concepts, not trivia.** "Which model shipped Tuesday" is a bad question; "you have a 40k context and three tools — where does the tool spec go and why" is a good one. Mix multiple-choice and short answer. Each carries an `explanation` that says *why*. Weight toward items at `acted` but not `verified`. No score history, no streaks, no gamification. **The model never chooses MC option order** (Patch 2 — position bias put every correct answer first): it returns `correct` and `distractors` separately, and the pipeline places the answer with a deterministic seeded shuffle, spreading correct positions across the quiz. Stored shape stays `options`/`answer`. The validator warns when the correct option is the longest in most MC questions — the other tell, which only the prompt's distractor-length rule fixes.
- **One task**, 20–40 minutes, concrete, finishable in one sitting, that leaves a file, script, or measurement behind. `verifies[]` lists the item ids it covers.

---

## 5. Data model

Supabase Postgres. RLS on every table, policy = `auth.uid() = owner_id` (or simply `true` for a single-user deployment with the service key confined to the Inngest functions — the build session picks, but say which in the README).

```sql
-- One row per edition. The digest JSON is the contract; keep it whole.
create table digests (
  id           text primary key,              -- '2026-09-18-daily'
  kind         text not null check (kind in ('daily','weekly')),
  date         date not null,
  data         jsonb not null,                -- the full digest object, schema §6
  published_at timestamptz not null default now(),
  run_id       uuid references runs(id)
);
create index on digests (date desc);

-- Per-item reading state. This is what v1 could not do: the tap reaches the pipeline.
create table item_state (
  item_id      text primary key,
  mastery      text not null default 'unseen'
                 check (mastery in ('unseen','seen','acted','verified')),
  thumbed      boolean not null default false, -- §8.0a; there is no downvote
  thumb_reason text check (thumb_reason in ('useful','interesting','well_made')),
  thumbed_at   timestamptz,
  first_seen   text references digests(id),
  carry_count  int not null default 0,
  kept         boolean not null default false, -- on the Kept shelf; exempt from expiry (§8.1)
  kept_note    text,                           -- optional one line: why it was worth keeping
  kept_at      timestamptz,
  removed      boolean not null default false, -- hidden from the archive by hand
  expires_on   date,                           -- set on first render to date + 60; null once kept
  updated_at   timestamptz not null default now()
);
create index on item_state (kept) where kept;
create index on item_state (expires_on);

-- Run log. Every execution, successful or not.
create table runs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text not null default 'running' -- running | ok | failed | quiet
                check (status in ('running','ok','failed','quiet')),
  cost_usd    numeric(10,4),
  models      jsonb,                          -- {extract: '...', select: '...'} actually used
  sources_ok  text[],
  sources_bad text[],                         -- with the status code, e.g. 'openai-news:403'
  error       text,
  notes       text
);

-- Editable config, so changing the rules doesn't need a deploy.
create table pipeline_docs (
  key      text primary key,                  -- 'prompt' | 'sources' | 'profile' | 'prd'
  markdown text not null,
  updated_at timestamptz not null default now()
);

-- Web push subscription(s). Usually one row.
create table push_subscriptions (
  endpoint   text primary key,
  keys       jsonb not null,                  -- {p256dh, auth}
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
```

`pipeline_docs` matters more than it looks. The whole point of v1's prompt files was that the rules are editable without touching code. Keep that: `SOURCES.md`, `PROFILE.md`, and the pipeline prompt live in the table, and there's a tiny authenticated page to edit them. Seed the table from the repo's `prompts/` directory on first run so the files remain the source of truth in git.

**PROFILE.md keeps its "Unknown" section** — the running list of things that, if known, would let the digest stop hedging about her work.

---

## 6. Digest schema

The JSON stored in `digests.data`. This is the contract between pipeline and reader; lock it before building either side. It is **v1.1 as shipped** — the two weeks of existing digests are the schema of record, and the build session should import them (§12) and validate against them.

```jsonc
{
  "id": "2026-09-18-daily",
  "type": "daily",                  // daily | weekly
  "date": "2026-09-18",
  "items": [ /* Item */ ],          // max 3 new (daily) / 3–4 (weekly), plus carried
  "shipped": [ { "id", "line", "action", "sources" } ],
  "held":    [ { "id", "note", "url" } ],   // url added at step 4: without it, held was write-only — Sunday couldn't ground a citation for an item whose page had aged out of its fetch window
  "footer_note": "string | null",
  "run_log": { /* structured audit, 2026-10-16 — src/lib/runlog.ts */ } | null,   // was a free-text line; it grew 2k → 8.4k chars in 3 weeks (the model listed every decline, and each run was fed the last 8 logs). Now counts not lists, ≤6 notable declines, ≤4 standing issues; only standing_issues carry to the next run; shape problems warn, never fail. Older editions keep string logs.

  // weekly only
  "diagram": { "mode": "week|concept", "concept": "…", "alt", "caption", "svg" },
  "quiz":    [ { "item", "type": "mc|short", "prompt", "options", "answer", "explanation" } ],
  "task":    { "title", "est_minutes", "verifies": [], "steps": [], "keeps": "" }
}
```

```jsonc
// Item
{
  "id": "claude-code-agents-md-mods",
  "tag": "shift",                   // shift | lesson | technique | debate
  "headline": "Under 12 words",
  "why_it_matters": "Significance first, then what it touches for her.",
  "topic": "prompting|models|agents|tooling|research|industry",
  "tier": 1,                        // 1 | 1.5 (curated video) | 2 — never rendered
  "convergence": 4,                 // distinct independent domains
  "primer": { "term": "…", "text": ["para", "para"] },   // optional
  "media":  { "kind": "video", "url", "thumb", "minutes", "channel" },  // optional
  "sources": [ { "name", "url", "date" } ],
  "action": { /* one of the three below */ },
  "diagram": null,                  // weekly items: always null; daily: { alt, caption, svg } on at most one item (§4.1)
  "quiz_worthy": true,
  "first_seen": "2026-09-18-daily",
  "carry_count": 0,
  "mastery": "unseen"
}
```

```jsonc
{ "kind": "none" }

{ "kind": "change", "target": "your repos", "steps": ["…"],
  "before": "optional", "after": "optional", "est_minutes": 10 }

{ "kind": "read", "url": "https://…", "est_minutes": 15,
  "highlights": ["3–5 bullets carrying the actual substance"],
  "why_read_anyway": "what the original has that the highlights can't" }
```

### 6.1 Validation is load-bearing

A `validateDigest(data, kind)` function runs before anything is written to the database, and its failures are fed back to the model for **up to two retries with the error text in the prompt**. This is how the rules survive a model that's having an off day. It enforces at minimum:

- item count within the cap for the kind
- `tag` in the fixed set
- headline ≤ 14 words (hard), warn at 12
- every source URL is a real `http(s)` URL that appeared in the fetched text — not a plausible-looking invention
- `action.kind` in the three-value set
- weekly has a diagram, exactly 5 quiz questions, and a task
- vendor cap not exceeded
- at most one item per digest names Policy Assistant (§4.3, Patch 2)
- at most one item diagram in a daily; none in weekly items (§4.1, Patch 2)
- warn when the correct MC option is the longest in most questions (§4.6, Patch 2)

---

## 7. Pipeline

One Inngest function per kind, sharing stages. Cron is timezone-aware (built at step 4, resolving the DST trap the second of the two ways this section originally offered): `TZ=America/New_York 30 6 * * 1-5` daily, `TZ=America/New_York 0 7 * * 0` weekly — 6:30/7:00 Eastern year-round, nothing to shift in November. (Originally specified as UTC `30 10 * * 1-5` / `0 11 * * 0`, which would have silently become 5:30/6:00 once EST started.)

```
fetch    →  extract  →  select+write  →  validate  →  carry  →  persist  →  notify
(no model)  (cheap)     (strong)         (code)      (code)    (code)      (code)
```

**fetch** — plain HTTP, no model, no browser. ~35 sources (`SOURCES.md`), mostly RSS/Atom with a handful of HTML scrapes and two JSON APIs. Tier 1 pages, the HN front page, the YouTube channel list, convergence searches. Each source is its own `step.run` so one 403 doesn't fail the run. Known blockers to expect and not fight: `karpathy.bearblog.dev` and `openai.com` return 403 to scripts; both are covered indirectly through Willison and HN. **Record them in `runs.sources_bad` rather than pretending they were read.** v1's `fetch_sources.py` already implements all of this and its logic should be ported rather than rewritten.

**Source health is a build requirement, not a nice-to-have.** Thirty-five feeds rot silently, and a dead source looks exactly like a quiet week. Every run writes per-source outcome with status codes to `runs.sources_ok` / `runs.sources_bad`; **any source failing three consecutive runs is named once in the digest footer**. Not an alert — a line she'll see. A source dead for two weeks is deleted from `SOURCES.md` rather than left in as decoration.

**extract** — one cheap-model call per source. Turns a page into candidate items: facts and URLs only, no judgment, no ranking. This is the bulk of the tokens and the reason the extract model stays cheap.

**select + write** — one strong-model call for the daily; two for the weekly (amended at step 4, was "one" for both). Receives every candidate, the last several digests (so nothing repeats), the accumulated thumbs from `item_state` (as ranking signal only — §8.0a), and the full rule set from `pipeline_docs`. Returns the digest JSON. One item every two runs is chosen with the thumbs withheld (§8.0b) and named in the run log. The weekly's diagram, quiz, and task are a **second call, written from the first call's selection** (same model, same validate-and-retry contract): the first live weekly (2026-09-20) proved a single generation carrying items + diagram SVG + quiz + task can outlive even Vercel's 800s Fluid ceiling, and 800s is the largest knob there is. Selection judgment stays in one call; only the derived material moved.

**carry** — code, not a model. PRD §8 below.

**persist** — insert the digest, upsert `item_state` rows for new items, close out the `runs` row with cost and source status.

**notify** — one web push. §9.

### 7.1 Cost

Roughly $0.50–$1.00/day: about $0.10 extract, $0.10–$0.45 select, plus X if enabled. Every run writes its actual cost to `runs.cost_usd`, so after two weeks there's a real number instead of an estimate. Model per stage is an environment variable, not a constant.

### 7.2 The X question — decided: not in v1

X is the largest gap in the source list, and the options were priced (2026-09-20):

| Route | Cost | Verdict |
|---|---|---|
| **xAI `x_search`** | $5 per 1k posts fetched, $10 per 1k profiles. At 60 posts/weekday ≈ **$7/month**, plus negligible Grok tokens. Prepaid credits, **no subscription tier**. | Cheapest programmatic route by a wide margin |
| **X API Basic** | **$200/month** for 15k reads. Free tier is write-only, 500 posts, no read access. Next tier up is $5,000. | 25× the cost for no more value here |
| **Consumer Grok / X Premium+** | Subscription, but gives a chatbot — **no API key**. | Doesn't apply |
| **Bluesky** | Free, no auth, already in `SOURCES.md` | Partial overlap; worth wiring first |
| **Nothing — rely on secondary sources** | $0 | **Chosen for v1.** See below |

So xAI is the right answer *if* the digest needs X. It probably doesn't yet: **Simon Willison, Hacker News and The Zvi already function as X aggregators**, quoting and summarizing the significant posts within about a day — and §2 says this is explicitly not real-time. The marginal value of direct access is roughly one day of latency plus the posts that never get aggregated at all.

There's also an operational cost that doesn't show up in the price. xAI credits are **prepaid**, so a balance hitting zero silently kills a source — which is precisely the failure mode this entire rewrite exists to eliminate. Adding a dependency that can fail quietly at 6am, before the reliability target in §1 has been met for a single month, is the wrong order of operations.

**Decision: ship without it.** The code path stays (`XAI_API_KEY` absent → step skipped cleanly). After a month of real runs, answer it with data: the run log records, per selected item, which source first surfaced it. If a meaningful share arrived via an X-quoting source *and* the day of latency actually cost something, buy the key then — it's $7/month and the integration is already written.

**If enabled, `X_MAX_POSTS` is a real spending cap**, not a style choice — billing is per post fetched, so an uncapped pull on a busy day can pass a dollar by itself.

---

## 8. Carry-forward and mastery

**No bookmark feature.** A bookmark is a promise to future-me that future-me won't keep, and the list becomes its own source of guilt. The digest remembers instead.

| State | Meaning |
|---|---|
| `unseen` | never rendered |
| `seen` | the digest containing it was opened |
| `acted` | "Done" tapped — a neutral "handled", never a judgment |
| `verified` | a quiz question about it answered correctly, or the related task completed |

**Rule:** at each daily run, any Tier 1 item still at `seen` or below is re-included with `carry_count + 1`. After **3 carries** it's archived silently and never resurfaces. Tier 2 items don't carry at all — if it mattered, convergence brings it back.

**Cap the carried list at 4 and sort freshest first.** v1 shipped a day with nine carried items that dwarfed the three new ones. And the cap must prefer *recent* carries: an early version sorted oldest-first, which pushed out yesterday's items in favor of three-day-olds that were about to expire anyway.

Carried items render visually distinct, sort below new items, and don't count against the three-item cap.

## 8.0a Feedback: thumbs-up only

**There is no downvote and no dismissal.** This reverses v1, where "Not relevant" was a first-class action feeding a negative signal into the selector. Drop it entirely — including the `dismissed` / `dismiss_note` columns.

The reasoning, in Tiffany's words: she doesn't want to lose a whole area of learning because one item in it didn't land. A downvote on a Vercel talk teaches the filter "less Vercel," when the truth was "not that talk, that day." Negative signal from a sample of one is mostly noise, and its errors compound silently — you never find out what stopped arriving.

So the only feedback is a **thumbs-up**, optionally resolved into one reason:

| Reason | What it means | What the pipeline does with it |
|---|---|---|
| `useful` | I'm going to do something with this | Confirms the consequence axis for that kind of item |
| `interesting` | I'm glad I know this | Widens outward — adjacent debates, that thread's people, what else that source is doing |
| `well made` | I liked how this was presented | **About form, not topic.** A run of these on videos, or on items with a diagram or primer, is a directive about presentation, not coverage |

Splitting the thumb three ways is the part that makes it learnable. An undifferentiated like can't distinguish "cover more of this" from "present more things like this," and those pull in completely different directions. One tap gives a bare thumb; the reason chips appear inline after and are always skippable.

**Absence of a thumb means nothing.** She may not have opened the page. Never infer rejection from silence.

### 8.0b The exploration floor

Positive-only signal is a ratchet. With nothing pulling the other way, the filter narrows toward whatever landed early and slowly stops showing her the thing she didn't know she wanted — which is the entire point of the product.

The counterweight is structural, not a model instruction: **at least one item every two runs is selected without reference to the thumbs at all**, on the two axes in §4.2a alone. The run log records which item that was, so drift is visible in `runs`. A week with no unsignalled pick means the filter has closed in.

Thumbs rank. They never exclude.

### 8.0c What replaced dismissal

Carry-forward needs some way for an item to stop following her around, and dismissal used to be it. Now:

- **Done** still marks `acted` and stops the carry. It is a neutral "handled," not a judgment.
- Everything else ages out on its own after 3 carries, as §8 already specifies.

That's sufficient. The carry cap was always doing most of this work; dismissal was doing the rest at the cost of a signal that misleads.

## 8.1 The archive, Kept, and expiry

The archive's unit is the **item**, not the edition. Editions are how the digest is produced; items are how a thing is remembered. You go looking for "the AGENTS.md one," not for "Thursday." So the archive lists items with their date as metadata, grouped loosely by week.

Three mechanisms keep it from becoming a pile:

**Expiry, by default.** Every item gets `expires_on = date + 60` when it's first rendered. Past that, it drops out of the archive on its own. A nightly (or on-run) sweep does this; the digest JSON is never deleted, so an expired item is still in the edition it came from and still reachable at `/d/<id>`. Only the browsable list shrinks. **The user should never have to curate for the list to stay short** — that's the whole point, and manual pruning as the only mechanism would fail exactly the way everything else in this project has failed.

**Keep, which exempts.** A kept item sets `kept = true`, clears `expires_on`, and moves to the Kept shelf. Kept items never expire.

**Remove, which is immediate.** Swipe and it's gone from the archive now rather than in 60 days. Sets `removed = true`. It is not a delete — the item stays in its edition — so there's no destructive-action confirmation and no undo dialog to design.

### What Kept is, and what it must not become

§8 rejects bookmarks, and this is the feature that could quietly reintroduce them. The distinction that keeps it honest:

> **Kept is a shelf, not a queue.** An item lands there because you already did something with it and want to find it again — not because you still owe yourself a read.

Concretely, that shapes three decisions:

- **Keep is offered in the archive, not in today's digest.** Keeping happens after the fact, looking back. Putting a Keep button next to a fresh item turns it into "save for later," which is the failure mode.
- **`kept_note` is past tense.** The optional line is "what this changed" — *you standardized on CLAUDE.md across four repos after this* — not "read properly later." The UI's placeholder should say so.
- **No count anywhere but the Kept screen itself.** No badge on the archive tab, no "6 kept" nag on the daily. The same no-badge rule as everywhere else.

If the Kept shelf ever grows past ~30 items, that's a signal the distinction has eroded and it's worth revisiting — but don't build a cap for it now.

---

## 9. Reader

Next.js App Router, one route group, installed to the iPhone/iPad home screen.

### 9.1 Routes

| Route | What |
|---|---|
| `/` | today's daily — or the most recent one if today's hasn't run |
| `/weekly` | the latest weekly, with the interactive quiz |
| `/d/[id]` | any edition, with prev/next |
| `/archive` | every item that hasn't expired or been removed, newest first, grouped by week; swipe a row for Keep / Remove |
| `/kept` | the Kept shelf — items exempt from expiry, each with its optional note |
| `/admin` | authenticated: edit `pipeline_docs`, view `runs`, trigger a run by hand |

### 9.2 PWA requirements

Two hard iOS constraints that shape the UX and must not be discovered late:

1. **Push only works when the app is on the home screen.** The Push API does not exist in a Safari tab on iOS — only in an installed PWA. So the app needs a first-run screen that explains Add to Home Screen and detects `display-mode: standalone` before offering notifications.
2. **The permission prompt must be triggered by a user gesture** — a tap on a button. Requesting on page load is rejected outright. So: a "Turn on the morning nudge" button, not an automatic prompt.

Also: `localStorage` is separate between the installed PWA and the browser context, which is a second reason state belongs in Supabase and not the browser.

Beyond that — manifest with name, icons, `display: standalone`, theme colors for light and dark; a service worker handling `push` and `notificationclick`; offline caching of the last ~10 editions so it reads on the subway.

### 9.3 Notification

One push per edition, around 6:30am Eastern. Body is the top headline. Tapping opens `/`. **No badge count, ever** — a badge is an unread count, and an unread count is the stated failure mode of this entire project. If the push fails, the edition is still there; a failed push writes to `runs.notes` and never blocks the run.

### 9.4 Interaction

- Tap **Done** on an action → `item_state.mastery = 'acted'`, persisted server-side.
- Tap **the thumb** → `thumbed`. Three reason chips (Useful / Interesting / Well made) appear inline and are always skippable; a bare thumb is a complete action. No downvote exists anywhere in the UI (§8.0a).
- Opening an edition marks its `unseen` items `seen`.
- Quiz: multiple-choice graded client-side against the stored answer. **Short answers get a model call** with the source material in context, and the grading explains *why*, not just right/wrong. Correct → the underlying item goes `verified`. Wrong → back to `seen`, which returns it to carry-forward. This is the one place the reader talks to a model, and it needs a small authenticated API route.

### 9.5 Design

**Name: Diff** (renamed from Delta 2026-10-16, her call, alongside the new icon — a D beside a git diff gutter, `design/icons/icon.svg`). Masthead `Diff` on dailies, `Diff · Weekly` on Sundays; the home-screen app is named `Diff`. Infra names stay — repo, Vercel project `daily-delta`, digest ids, the Inngest app id, the fetcher's User-Agent — the same rule as the earlier Daily Delta → Delta rename. Where older text below says "Delta", read "Diff".

**Do not port v1's visual styling.** v1 used IBM Plex on cool slate and teal — a generic developer-tool palette that has nothing to do with Tiffany's own work. v2 uses the DotTif **Scientific Clarity** palette: the brand guide reserves the warm Lab Notebook variant for editorial and blog content and excludes it from product UI, so Delta reads as a sibling product (Prise, Sis, Stashed, Capsule), not a blog page.

The mockups are the reference for spacing, hierarchy and colour — but **their `width: 390px; height: <n>px` roots are design-tool artboards, not the layout.** The real container is a fluid single column.

```css
:root {
  --bg:        #f8f7f4;
  --card:      #ffffff;
  --subtle:    #f0efec;
  --rule:      #e8e6e1;

  --ink:       #1a1a2e;   /* 15.9:1 */
  --body:      #4a4a5c;   /*  8.1:1 */
  --muted:     #5a5a6c;   /*  6.3:1 — see the note below */

  --accent:      #80513d; /*  6.2:1 as text, 6.6:1 as a fill with white */
  --accent-soft: #f4efec;
  --accent-line: #d8c4bb;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0d1117; --card: #161b22; --subtle: #21262d; --rule: #30363d;
    --ink: #c9d1d9; --body: #8b949e; --muted: #8b949e;
    --accent: #58a6ff; --accent-soft: #12263f; --accent-line: #264063;
  }
}
```

Dark follows `prefers-color-scheme` by default; a muted sun/moon footer button pins the other side via `data-theme` on `<html>`, applied before first paint from `localStorage`. Toggling back to what the OS already prefers clears the override, so the page follows the OS again. iOS keeps that storage separate between the installed PWA and the Safari tab (§9.2) — acceptable for a display preference; move it server-side at step 5 only if setting it twice grates.

**`--muted` is deliberately not the brand's value.** `--dtl-light-text-muted: #8a8a9c` measures **3.16:1** on `#f8f7f4` and fails AA for small text — and `--muted` carries every meta line, source name and run-log line on the page. `#5a5a6c` is the same hue at 6.3:1. Worth fixing in `design-tokens.css` too; it will bite any DotTif product that uses it.

**The accent is `#80513d`** — Specimen Blue's recipe rotated to clay. Distinct from the parent blue and from Sis sage, so Delta reads as a sibling rather than a variant. It is the only warm thing on the page, which is what makes "accent means you can act on it" legible now.

Tag chips are **solid fills** — white text on the fill in light, dark text (`#0d1117`) on a light fill in dark. All 5.0–7.7:1 against the page in light, 6.6–8.6:1 in dark. The same five values colour the archive and Still-open dots. `shift` takes Specimen Blue now that the accent has moved off it.

| tag | light fill | dark fill |
|---|---|---|
| `shift` | `#3d5a80` | `#79a6e0` |
| `lesson` | `#8a6408` | `#d6a83c` |
| `technique` | `#3f6b4e` | `#68b585` |
| `debate` | `#63407a` | `#b08ac9` |
| `landscape` | `#4a5568` | `#8e9bb3` |

Type — four faces, one job each:

```css
--font-display:   'Playfair Display', Georgia, serif;   /* date, headlines */
--font-editorial: 'Source Serif 4', Georgia, serif;     /* italic captions, primers */
--font-body:      'DM Sans', system-ui, sans-serif;     /* body, controls */
--font-mono:      'JetBrains Mono', monospace;          /* every machine fact */
```

Playfair runs lighter than Newsreader did: the date is **31px / 500**, item headlines **22px / 600 / 1.3**. Nothing below 20px uses it — its hairlines get fragile. Source Serif 4 italic carries the diagram caption, the Kept intro and the quiet-day line.

Four rules that carry the look, and are worth defending against later "improvements":

1. **The accent is only ever used for something you can act on** — the action row, links, Done, the weekly task. Everything else is ink on paper. It is the only warm colour on a cool page; the moment it decorates a heading, the page stops telling you where to look.
2. **Rules, not boxes.** Items are separated by hairlines on a continuous ground. Give each item a card and three items start to look like a feed.
3. **Each face has one job.** Playfair Display for the date and headlines (the part you read), Source Serif 4 for editorial italics, DM Sans for body and controls, JetBrains Mono for every machine fact — counts, timings, tags, source names, run log. Body copy never goes in mono.
4. **A design token is a colour plus the job it does.** A colour as a 1px border and the same colour as 11px text are different requirements. Any token that lands under 4.5:1 as text gets a darker sibling rather than being used as-is.

Measurements worth keeping: fluid single column — `width: 100%; max-width: 34rem` (544px) with 20px gutters, widening to `40rem` (~70ch) at ≥900px where body type grows to 17px, the date to 38px and headlines to 25px. No fixed heights anywhere; content determines height. Phone-scale type: `why_it_matters` at 14.5px / 1.58, headlines at 22px / 1.24 / 600. All touch targets ≥ 44px. Single column always — a digest of three items does not want a sidebar.

---

## 10. Build order

Each step is shippable and the early ones have kill points. Do not build ahead.

1. **Schema + import.** Create the tables, import the existing two weeks of digests from the v1 artifact database and the `daily-delta` repo, and render one imported edition as a static Next.js page. **Kill point:** if the old digests don't validate against §6, fix the schema now, not later.
2. **Reader, read-only.** All four public routes rendering from Supabase. Deploy to Vercel. Read it on the phone for a day.
3. **Pipeline, manually triggered.** Inngest function with all stages, invoked from the Inngest dashboard. Run it by hand for three days and compare its output against the v1 editions. **Kill point:** if quality dropped versus v1, the prompt or the model tier is wrong — fix before scheduling.
4. **Schedule it.** Turn on the cron. Run a full week untouched. This is the step that had to exist; everything before it is preparation for being able to trust it.
5. **State sync.** Done and thumbs writing to `item_state`, and the selector reading thumbs as ranking signal. Keep/Remove and the expiry sweep ride along here — same table, same API route, and the archive can't be item-level without it.
6. **PWA + push.** Manifest, service worker, install screen, subscription flow, the morning notification.
7. **Weekly.** Diagram, quiz with model-graded short answers, task.
8. **Admin page.** Editing `pipeline_docs`, viewing runs.

Step 4 is when the two Cowork scheduled tasks get deleted and v1 is retired.

---

## 11. Explicitly not in v1 scope

- **Audio.** Decided out for now. Don't box it out of the data model — a `digests.audio_url` column costs nothing — but don't build it. When it happens, it needs a voice-script variant of each blurb, because prose written to be scanned reads badly aloud.
- **Web-wide convergence.** Convergence currently counts distinct domains among Hacker News hits, which is Hacker-News-shaped. The AI Gateway offers Exa and Parallel search with date filters, which would measure it across the actual web for about a cent a run. Worth doing, not first.
- **Multi-model consensus.** The original reason for leaving Cowork was partly "trigger a few models." The one place that's genuinely justified is X access via Grok, which is in scope as an optional source. Running the same selection through several models and comparing is a research project, not a feature.
- Anything with a streak, a score history, or a badge.

---

## 12. Migration

Two weeks of real editions exist and are the most valuable test fixture available. Don't start with an empty database.

- **Digests:** in the v1 artifact's database, collection `digests`, one document per edition. Also present as JSON files in the `daily-delta` repo under `digests/`.
- **Prompt files:** `PIPELINE_PROMPT.md`, `SOURCES.md`, `PROFILE.md` — in the repo's `prompts/` and in the artifact database's `pipeline` collection. These seed `pipeline_docs`.
- **Fetching logic:** `pipeline/fetch_sources.py` in the repo. Port it; the 403 handling, the YouTube discovery, and the convergence counting are all things that were learned the hard way.
- **Rendering:** `pipeline/render.py`. Port the CSS as-is; rewrite the markup as components.
- **Mastery:** v1's per-item state lived in browser `localStorage` and is not recoverable. Start `item_state` fresh; it costs a few days of carry-forward accuracy and nothing else.

---

## 13. Open decisions for the build session

1. **Auth shape.** Supabase Auth with a magic link is the obvious answer for a single user, but a signed cookie against one env-var secret may be less machinery. Pick one and write down why.
2. **RLS vs service-key-only.** Single-user makes both defensible. State the choice in the README so the next session doesn't have to infer it.
3. **Inngest vs Vercel Workflows**, if Inngest fights the deployment. Same logic either way.
4. **How the reader renders items** — a component per `tag`, or one component with variants. v1's renderer was one function with branches and got unwieldy around the video cards.
5. **Whether `/admin` is worth building at all**, versus editing `prompts/` in git and re-seeding on deploy. Git is honestly fine and it's one less surface.

---

## 14. How I'll know it worked

- The digest lands **every weekday**, without me checking whether it ran.
- I open it most weekdays without a reminder.
- The carried list stays short, meaning I'm acting on things.
- I make at least one real change to how I work per month because of something in here.
- I stop feeling like AI is a thing happening without me.

The first line is new, and it's the reason v2 exists.
