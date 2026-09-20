# Kickoff — paste this into the new session

> I'm building Daily Delta v2: a personal AI/engineering digest. Read `PRD.md` in full
> before writing any code — it's the spec, and §4 (content rules) is the part that took
> two weeks of real iteration to arrive at. Don't re-derive it.
>
> Stack is decided: Next.js on Vercel, Supabase for Postgres/Auth/Storage, Inngest for
> the scheduled pipeline, Vercel AI Gateway for model calls. I have accounts for all
> three. Start at build order step 1 (§10) — schema plus importing the existing digests
> in `fixtures/digests/` — and stop there so I can look at it before you keep going.
>
> `reference/` has the v1 Python that already works: `fetch_sources.py` (HTTP source
> fetching, 403 handling, YouTube discovery, convergence counting) and `render.py`
> (the layout and CSS, iterated on a real phone — but see the design note below; the
> *colors* are superseded). `prompts/` holds the rule files that seed `pipeline_docs`.
>
> The visual design is settled and lives in a Design artifact I'll share separately —
> PRD §9.5 has the tokens in copy-pasteable form, which is enough to build from.

## What's in this folder

```
PRD.md                  the spec — read this first
KICKOFF.md              this file
prompts/
  PIPELINE_PROMPT.md    the select+write MODEL prompt (judgment only, no tooling)
  SOURCES.md            ~35 sources, each probed 2026-09-19, with status recorded
  PROFILE.md            the ONLY facts about Tiffany's work the digest may assert
fixtures/digests/       9 real editions — the schema of record and the test fixtures
reference/
  PRD-v1.md             the original spec, for provenance
  fetch_sources.py      port the fetching logic; the source LIST is now in SOURCES.md
  render.py             port the layout; replace the palette per PRD §9.5
```

## Keys you'll need

| Env var | Where from |
|---|---|
| `AI_GATEWAY_API_KEY` | Vercel dashboard → AI Gateway → API keys |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Inngest dashboard → the app's keys |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | generate locally: `npx web-push generate-vapid-keys` (build step 6 — not needed earlier) |
| `XAI_API_KEY` | **optional.** Sign up at `console.x.ai`, load credits, then create a key under `console.x.ai/team/default/api-keys`. It is prepaid — no credits, no calls. Without it the X step is skipped and everything else runs. Before enabling it, check current `x_search` pricing at `docs.x.ai/developers/pricing` and set `X_MAX_POSTS` accordingly — xAI bills per post fetched, so this is the one key that can run up a bill on its own. |

## Don't

- Build an agent loop. The pipeline is ordinary code calling model APIs at fixed points.
  If a design has a model choosing which tool to call next, it's the wrong design here.
- Add a badge count anywhere. An unread count is the stated failure mode of the project.
- Add a downvote or a dismiss. Thumbs-up only — PRD §8.0a says why, and the reasoning
  matters more than the rule.
- Skip the Tier 2 convergence step because Tier 1 already produced three candidates.
  That shortcut is exactly how v1 turned into a vendor newsletter.
- Try to get past a Cloudflare challenge with a headless browser. Two sources are behind
  one (SOURCES.md says which) and both are covered indirectly. A scheduled job that
  depends on solving a bot challenge will fail at 6am for reasons nobody remembers.

## Verify on first deploy

A few things were probed from a sandbox with narrower egress than Vercel will have.
Re-check these once, early, and update `SOURCES.md` with what you find:

- `github.com` release feeds and `github.com/trending` — 403 from the probe environment,
  very likely fine from Vercel. Worth real effort; a release feed is the cleanest
  possible `shipped[]` source.
- `public.api.bsky.app` — connection dropped twice; needs no auth, so probably egress.
- `buttondown.com/ainews/rss` — resolves, but the latest entry says "We have moved!!".
  Find the new URL or drop it.
