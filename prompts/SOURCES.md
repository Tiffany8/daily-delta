# Digest sources (v2)

Every URL below was probed on **2026-09-19** from a cloud sandbox. Status is recorded honestly: a source that can't be fetched says so, rather than sitting in the list pretending to work. Re-probe on setup — feeds rot.

**A caveat on the "blocked" marks.** Some failures are the probe environment's egress policy, not the source. The `github.com` family is the big one: `raw.githubusercontent.com` returns 200 while `github.com` and `api.github.com` return 400/403 from that sandbox. Those feeds will almost certainly work from Vercel/Inngest. **Verify them once on first deploy before deciding they're dead.**

**Re-probed 2026-09-19 from a dev machine** (wider egress than the sandbox, still not Vercel): the `github.com` release feeds and `github.com/trending` all return 200 with real content — the sandbox 403s were egress, as suspected. `buttondown.com/ainews` confirmed moved; new feed is `https://news.smol.ai/rss.xml` (200, live). Still murky and to be settled by the first runs' `sources_bad`: `public.api.bsky.app` 403'd to curl, `r/LocalLLaMA/.rss` returned 200 with an empty body, and `tldr.tech` rate-limited a single request. All three are wired in the fetch stage anyway — a failure is a recorded status code, not an outage.

---

## The composition problem this list fixes

v1 had roughly ten Tier 1 sources and **five of them were Anthropic** (news, engineering, platform release notes, Claude Code changelog, model pages). Every other lab shared a single line. The vendor-balance guard was doing real work, but a cap can only ration a skewed pool — if the candidates are 60% one company, "at most 2 of 3 slots" is the best a filter can do with what it's given.

The fix is upstream: ~35 fetchable sources, of which Anthropic is now five. The cap stays as a backstop, but it should rarely bind.

---

## Tier 1 — always read, a single mention makes an item eligible

### Practitioners (RSS, all verified 200)

| Source | Feed | Why |
|---|---|---|
| Simon Willison | `https://simonwillison.net/tags/ai.atom` | The AI tag feed, not `atom/everything` — the full feed carries his Datasette and photography posts. Highest-value single source in the list. |
| Hamel Husain | `https://hamel.dev/index.xml` | Evals, applied LLM engineering. |
| Eugene Yan | `https://eugeneyan.com/rss/` | Applied ML/LLM patterns, long-form. |
| swyx | `https://www.swyx.io/rss.xml` | AI engineering as a discipline; Latent Space's other half. |
| Chip Huyen | `https://huyenchip.com/feed.xml` | Production ML and LLM systems design. |
| Max Woolf | `https://minimaxir.com/index.xml` | Empirical, skeptical, runs the experiment. |
| Drew Breunig | `https://www.dbreunig.com/feed.xml` | Model behavior and system prompts, sharp and short. |
| Nathan Lambert (Interconnects) | `https://www.interconnects.ai/feed` | Lab dynamics, RLHF/post-training, who's doing what. |
| Ethan Mollick (One Useful Thing) | `https://www.oneusefulthing.org/feed` | Adoption and practice — how people actually use this. |
| Sebastian Raschka (Ahead of AI) | `https://magazine.sebastianraschka.com/feed` | Architecture explainers, deeply sourced. |
| The Zvi | `https://thezvi.substack.com/feed` | Exhaustive weekly roundup. Use as a *convergence detector* — if it leads with something, that's the discussion. Do not link it as a primary source. |

Eleven practitioners, up from four. Willison, Husain and Karpathy alone were too narrow a slice of one community — this adds evals, serving, lab dynamics, adoption, and empirical skepticism as distinct voices.

### Labs and vendors

| Source | Fetch | Notes |
|---|---|---|
| Anthropic news | `https://www.anthropic.com/sitemap.xml` → `/news/*` posts | No RSS exists — `/rss.xml`, `/news/rss.xml`, `/engineering/rss.xml` all 404. The index page gave titles only under one URL; since 2026-10-16 each recent post is fetched from the sitemap with its own URL and `datePublished` (sitemap `lastmod` moves on edits, so it only prefilters). Filter to product/model/dev-facing. |
| Anthropic engineering | `https://www.anthropic.com/sitemap.xml` → `/engineering/*` posts | Same mechanism; posts now arrive dated. Almost always digest-worthy. |
| Claude Platform release notes | `https://platform.claude.com/docs/en/release-notes/overview` | Highest-signal source for "what do I have to change." |
| Claude Code changelog | `https://code.claude.com/docs/en/changelog` | Surface only: new commands, settings, permission/caching/cost changes, breaking changes. |
| Model "what's new" pages | `https://platform.claude.com/docs/en/models/<model>/whats-new-<model>` | Fetch on any model launch. The migration checklist is a ready-made `change` action. |
| OpenAI | `https://openai.com/blog/rss.xml` (RSS, 200) | Works — the HTML site 403s to scripts, the feed does not. |
| Google AI | `https://blog.google/technology/ai/rss/` (RSS, 200) | |
| Google DeepMind | `https://deepmind.google/blog/rss.xml` (RSS, 200) | |
| Hugging Face blog | `https://huggingface.co/blog/feed.xml` (RSS, 200) | High volume — select hard. Best single window on the open-weights ecosystem. |
| Mistral | `https://mistral.ai/news` (HTML, 200) | No RSS (`/news/rss.xml`, `/news/feed.xml` both 404). Scrape. |
| Meta AI | `https://ai.meta.com/blog/` (HTML, 200) | No RSS (`/blog/rss/` 404). Scrape. |
| xAI | — | `x.ai/news` sits behind a Cloudflare challenge (403). Covered via convergence and the optional X feed. |

### Tooling changelogs — the things she actually builds on

| Source | Fetch | Status |
|---|---|---|
| Vercel | `https://vercel.com/atom` | 200, very high volume — filter to AI SDK / AI Gateway / functions. |
| Cursor | `https://www.cursor.com/changelog/rss.xml` | 200 |
| Fly.io | `https://fly.io/blog/feed.xml` | 200 — unusually good on agent infrastructure. |
| Sourcegraph | `https://sourcegraph.com/blog/rss.xml` | 200 — coding-agent economics and practice. |
| GitHub releases | `https://github.com/<org>/<repo>/releases.atom` | **200 from a dev machine 2026-09-19** (sandbox 403 was egress). Wired for `vercel/ai`, `langchain-ai/langgraph`, `openai/openai-python`, `anthropics/anthropic-sdk-python`, `anthropics/claude-code`, `modelcontextprotocol/modelcontextprotocol`. A release feed is the cleanest possible `shipped[]` source. Fallback if blocked: `raw.githubusercontent.com/<org>/<repo>/main/CHANGELOG.md`, which does return 200. |

### Tier 1.5 — curated YouTube

`python3 fetch_sources.py youtube` lists recent videos per channel; `video ID` pulls title, length, views, description, chapters. No transcripts.

| Channel | Why |
|---|---|
| @neondatabase | Vendor engineering explainers (her example: "MCP Just Got a Whole Lot Better", 5 min) |
| @aiDotEngineer | Conference talks from practitioners. High volume, select hard. |
| @AndrejKarpathy | Rare, long, high-signal |
| @LatentSpacePod | Practitioner interviews |
| @anthropic-ai | Official; overlaps the blogs |
| @mattpocockuk | AI dev workflow, short |

Selection: view velocity against the channel's own norm is the convergence signal. Prefer explainers of a *design shift* over product demos. ≤ 15 min can run in a daily; longer goes to Sunday with a one-line mention.

---

## Tier 2 — convergence-gated (3+ independent sources, rolling 7 days)

### Aggregators and discussion (all verified 200)

| Source | Fetch |
|---|---|
| HN front page | `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30` |
| Show HN | `https://hn.algolia.com/api/v1/search?tags=show_hn&numericFilters=points>60` |
| Ask HN | `https://hn.algolia.com/api/v1/search?tags=ask_hn&numericFilters=points>40` |
| Lobsters, AI tag | `https://lobste.rs/t/ai.rss` |
| r/LocalLLaMA | `https://www.reddit.com/r/LocalLLaMA/top/.rss?t=week` — **the `.rss` path works; `.json` returns 403.** Open-weights practice, GPU-poor reality, what people run locally. |
| LessWrong curated | `https://www.lesswrong.com/feed.xml?view=curated-rss` | Alignment and safety argument, for `debate` items. |
| arXiv cs.CL | `http://export.arxiv.org/api/query?search_query=cat:cs.CL&sortBy=submittedDate&sortOrder=descending` |
| HF Daily Papers | `https://huggingface.co/api/daily_papers?limit=20` — **the JSON API, not the HTML page**, which is JS-rendered and returns nothing to a scraper. |

### Newsletters — read for what they're covering, not what they conclude

| Source | Feed | Status |
|---|---|---|
| Latent Space | `https://www.latent.space/feed` | 200 |
| Import AI (Jack Clark) | `https://importai.substack.com/feed` | 200 |
| SemiAnalysis | `https://semianalysis.com/feed/` | 200 — compute, infrastructure, the money. The landscape layer nothing else covers. |
| TLDR AI | `https://tldr.tech/api/rss/ai` | 200 — low depth, but a good breadth check: if TLDR led with it and the digest missed it, ask why. |
| Pragmatic Engineer | `https://blog.pragmaticengineer.com/rss/` | 200, excerpts only (paywalled). Headlines still work as a convergence signal. |
| smol AI News | `https://news.smol.ai/rss.xml` | 200 — moved here from `buttondown.com/ainews/rss`, updated 2026-09-19. |

Three newsletters leading with the same topic in a week is convergence, and it's cheaper to detect than a search.

### Landscape — who's new, what's being adopted

| Source | Fetch | Status |
|---|---|---|
| GitHub trending | `https://github.com/trending?since=weekly` | **200 from a dev machine 2026-09-19** (sandbox 403 was egress). A repo going 200 → 9k stars in a week is real signal. Skip awesome-lists and course repos. |
| Show HN | see above | What people are actually launching. |
| Funding / company news | via HN, SemiAnalysis, Interconnects, convergence | Only when it changes the landscape — a new lab, a notable acquisition, a team leaving to start something. Not routine rounds. |
| X / Twitter | `XAI_API_KEY` → `x_search` (**enabled 2026-09-20**) | Was the single largest gap; now wired as source `x-search`: one direct `api.x.ai/v1/responses` call with the `x_search` tool, two-day window, capped at `X_MAX_TOOL_CALLS` (default 3) searches per run. **Spend note:** from 2026-09-21 xAI bills $5/1k posts *fetched* and the API has no per-post cap parameter — the caps are the tool-call limit and the narrow window. Tool fees land on the xAI console, not in `runs.cost_usd`; check the console balance occasionally, and remember a drained prepaid balance silently kills this one source (it degrades to skipped/failed and is recorded, never blocks the run). |
| Bluesky | `https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts` | Connection dropped twice from the probe sandbox — likely egress, not the API. Retry on deploy; it needs no auth. |

**Independence rule:** one original plus its reposts, quote-tweets and syndications counts as one source. Two people independently writing about the same paper counts as two.

---

## Known-blocked, and what to do instead

| Source | What's actually happening | Decision |
|---|---|---|
| **Andrej Karpathy's blog** | Not a user-agent problem and not robots.txt. `karpathy.bearblog.dev` returns `403` with `server: cloudflare`, `cf-mitigated: challenge`, and a "Just a moment… Enable JavaScript and cookies" body — on **every** path including `/feed/` and `/feed/?type=rss`, under both a curl and a full browser user-agent. It's a site-wide Cloudflare bot challenge that requires executing JS for a clearance cookie. His RSS exists; it is simply behind the same gate. | **Don't fight it.** He posts rarely, and when he does it hits HN and Willison within a day — both of which are already Tier 1. Coverage is indirect by design, not by failure. Revisit only if he starts posting weekly. |
| **x.ai/news** | Same Cloudflare challenge (403). | Convergence + the optional X feed. |
| **Boris Cherny / X-native practitioners** | X is not fetchable without the xAI key. | Their substance lands in the Claude Code changelog anyway. |
| **Anthropic RSS** | Doesn't exist at any path tried. | Scrape the HTML; both pages return 200. |
| **LangChain blog** | `blog.langchain.dev/rss/` returns 200 but zero items — it's a page, not a feed. | Use the `langchain-ai/langgraph` GitHub release feed instead. |

**Do not** route around a Cloudflare challenge with a headless browser. It's fragile, it breaks silently, and it's the kind of dependency that makes a scheduled job start failing at 6am for reasons nobody remembers.

---

## Source health — required, not optional

Thirty-five feeds will rot silently, and a quietly dead source is indistinguishable from a quiet week. So:

- Every run records per-source outcome in `runs.sources_ok` / `runs.sources_bad`, with the status code (`mistral:404`).
- **Any source failing three consecutive runs is surfaced in the digest footer**, once, by name. Not an alert, not an email — a line she'll see.
- A source failing for two weeks gets removed from this file rather than left in as decoration.
- The run log records the candidate count per tier. If Tier 2 contributes zero candidates for a week, the convergence step is being skipped.

---

## Source-type mix

Foundational-lab blogs are one input, not the center. Across a week of dailies, expect a spread: at least a couple of video or talk items, several practitioner posts, and Tier 2 convergence stories alongside the lab changelogs. **If three dailies in a row have zero non-lab items, the pass is skipping steps.**

---

## Selection filter (applied after eligibility)

Eligible ≠ included. An item earns a slot for **either** of two independent reasons. Both are first-class; neither is a consolation prize.

**1. Consequence — it changes what she does.** How she prompts, evaluates, structures agents, uses coding tools, or reasons about models, regardless of vendor. Tiffany is a senior SWE at Super.com who owns Policy Assistant (formerly Watson; a copilot for human customer-support agents that orchestrates support protocols, on the Claude API, Python + React/MUI — "agent" there means the support rep, not an AI agent), uses Claude Code and Cowork daily, and ships indie products under DotTif Labs.

**2. Currency — she'd be behind without it.** The discussion the field is having this week; a tool people are visibly adopting; a company or team that just appeared and matters; an argument that will shape how this work gets done. The test: *if someone senior brought this up on Monday, would not knowing it be a gap?* An item can qualify on currency alone with nothing to do about it.

Content that only matters to researchers or enterprise admins still scores low — that filter stays. What's removed is the requirement that everything route back to her own codebase. "Genuinely interesting to a curious senior engineer in this field" is now a sufficient reason, and the PRD's "interesting beats actionable" rule governs when the two conflict.

Across a week, expect both axes represented. A week of pure consequence means the pass is filtering for homework again.

## Reading her signal — and the limit on it

The only feedback the reader collects is a thumbs-up, optionally resolved into a reason (`useful` / `interesting` / `well made`). There is no downvote and no dismissal. **An item without a thumb carries no signal at all** — she may not have opened the page, or may have liked it and not tapped. Never treat absence as rejection.

How to use the thumbs, in order of how much weight they deserve:

- **`well made` is about form, not topic.** A run of these on videos, or on items that carried a diagram or a primer, is a directive about *presentation* — make more items look like that. It says nothing about what to cover.
- **`interesting` widens.** Follow the topic outward: adjacent debates, the people in that thread, what else that source is doing. It is not permission to cover the same story again.
- **`useful` confirms the consequence axis** for that kind of item.

**The exploration floor.** Positive-only signal is a ratchet — it narrows toward whatever landed early, and there is no mechanism pulling the other way. So: **at least one item every two runs must be selected without reference to the thumbs at all**, chosen purely on the two axes above. The run log records which item that was. If a week goes by with no unsignalled pick, the filter has closed in and the pass is doing it wrong.

Thumbs rank. They never exclude.

**Vendor balance guard:** Anthropic is now 5 of ~35 sources rather than 5 of 10, so this should rarely bind — but it stays as a backstop. Of the 3 slots, at least one should be a practitioner, a Tier 2 convergence, or a non-Anthropic development *when one of comparable weight exists*. If every candidate that day genuinely is Anthropic, that's fine — but the pass must have scored the others, not skipped them. The run log records how many non-Anthropic candidates were considered.
