# Build log

Do the next unchecked step. Stop where it says stop. Tick the box, append to Notes, and tell her what to look at.

Steps are separately reviewable on purpose. Finishing two in one session is worse than finishing one, because the review is where problems get caught cheaply.

---

## [x] 1 — Schema and import

Supabase schema per PRD §5. Import the nine digests in `fixtures/digests/` into `digests`, seeding `item_state` rows. Render one imported edition as a static page — ugly is fine, it exists to prove the data round-trips.

**Report which fixtures didn't validate and why. Never coerce one to make the import pass** — the set spans a v1.0 → v1.1 schema change (the earliest predate `tag`, `shipped[]`, `held[]`; none have `landscape`), and how that's handled decides whether her archive survives.

**Stop after:** the import result and one rendered edition. No app shell, no pipeline.

**Notes:** Done, reviewed (commit 59d61e8). All nine fixtures imported verbatim; two fail validation and were reported, not coerced: 2026-09-15 is pre-v1.1 (no top-level `id`, no `tier` on its 11 items, one 15-word headline) and 2026-09-17 carries that headline plus a 9-item carried list (v2 cap is 4). `npm run validate` reprints the full report. RLS decision: enabled with no policies, service-connection-only — recorded in README. `item_state` started fresh, 28 rows. Edition number is computed (rank by date), not stored.

---

## [x] 2 — Reader, read-only

All four public routes from PRD §9.1 (`/`, `/weekly`, `/d/[id]`, `/archive`) rendering from Supabase. Design per PRD §9.5 and `design/`. Deploy to Vercel.

No interactivity — no thumbs, no Keep/Remove, no quiz. Links and navigation only.

**Stop after:** it's deployed and she's read it on her phone.

**Notes:** Deployed: **https://daily-delta-pearl.vercel.app** (Vercel project `daily-delta`, Supabase project ref `vhidtzwftcrvsbbbmfho`, us-east-1, $10/mo compute). All four routes verified live against Supabase. Archive is read-only per this step — rows link to `/d/<edition>#<item>`, no swipe; weekly quiz reveals answers via a disclosure, nothing writes. Import lesson: SQL shuttled through the model corrupted the two thumbnail-heavy editions (caught by md5 check); the fix was a one-shot edge function importing all nine fixtures byte-faithfully from disk — every SHA-256 matched, 28 item_state rows, then the function was tombstoned (410). Connection detail worth remembering: the app uses the **transaction pooler** (`aws-0-us-east-1.pooler.supabase.com:6543`, user `postgres.<ref>`) because the direct host is IPv6-only; `?sslmode=require` in DATABASE_URL is stripped by [db.ts](src/lib/db.ts) and applied as `ssl: {rejectUnauthorized: false}` since pg treats the URL param as verify-full and rejects the pooler cert. No auth until step 5, so the URL is public — PRD §13.1 defers that on purpose. `design/FIX-LAYOUT-AND-COLOR.md` applied and deleted: the frame is now fluid (34rem, 40rem + larger type ≥900px — the mockups' 390px roots were artboards, not layout), `--muted` and the accent-as-text colours brought to WCAG AA via the `--accent`/`--accent-ink` split, and tag chips switched to solid fills with `shift` moved off the terracotta; corrected values are now the record in PRD §9.5. Box ticks when she's read it on her phone. `design/PATCH.md` applied and deleted (2026-09-20): renamed **Delta** — title, masthead (`Delta` / `Delta · Weekly`); digest ids, Inngest app id and the Vercel project slug untouched (they're infra, like the domain). Palette swapped to **Scientific Clarity** per the DotTif brand guide (clay accent `#80513d`, cool dark mode, `shift` chip on Specimen Blue) and type to four faces — Playfair Display for display (nothing below 20px, so the 18px quiz question takes Source Serif 4), Source Serif 4 for editorial italics, DM Sans, JetBrains Mono. `design/` replaced wholesale, `design/icons/` added; the step-6 manifest JSON and the iOS PNG-export note from the patch are preserved in `design/README.md` so deleting the patch loses nothing. PRD §9.5 is the record again; `--muted` is deliberately darker than the brand's `#8a8a9c`, which fails AA at 3.16:1. One patch instruction didn't apply as written: it pointed at a tag-hex table in PRD §4.2, but the only tag table with hexes is in §9.5 — updated there. Added same day at her request: a sun/moon footer toggle that pins light/dark over `prefers-color-scheme` (`data-theme` on `<html>` + localStorage, pre-paint script in layout.tsx so there's no flash; picking the OS's own side clears the override, returning to auto). Recorded in PRD §9.5.

---

## [x] 3 — Pipeline, manual trigger

All stages per PRD §7: fetch → extract → select+write → validate → carry → persist. Inngest function, triggered by hand from the dashboard. No cron yet.

`validateDigest()` is load-bearing — build it carefully, with the retry-on-failure loop that feeds the error text back to the model twice. It's the only thing enforcing rules that took two weeks to settle.

**This is the kill point.** Run it three days running and read the output next to the v1 editions in `fixtures/`. The question is not "did it run," it's "would she open this tomorrow." Check specifically: does every item lead with significance or just restate the news; is the source mix genuinely spread or has it collapsed back to lab blogs; are all source URLs real. If quality dropped against v1, fix the prompt or the select-stage model before anything gets scheduled.

Expect several rounds here. That's the work, not a setback.

**Stop after:** three manual runs she's read and signed off on.

**Notes:** Code done, deployed, committed (54a3a54). All stages as two Inngest functions (`digest-daily`, `digest-weekly`) served at `/api/inngest`; no cron. Each source is its own durable step — fetch+extract share the step so step state stays small (documented in `src/inngest/digest.ts`); structured sources (HN, arXiv, HF papers, YouTube, Bluesky) skip the extract model; a >50% extract-failure guard stops a gateway outage from publishing a manufactured quiet day. `validateDigest` retry loop verified live: a dry run on the free-tier model failed validation on attempt 1 (missing source dates), got the error text back, and passed on attempt 2. URL grounding is code, not trust — every cited URL must appear in the fetched corpus. Full local dry run: 47/48 sources ok (`bsky:403`), carry picked 4 freshest with right counts, valid digest out, $0.04 in model calls. `pipeline_docs` seeded to prod. Re-probe done: GitHub feeds/trending are 200 from real egress; smol AI moved to `news.smol.ai/rss.xml` (SOURCES.md updated). **Blocked on two account actions before the three sign-off runs:** (1) AI Gateway is on the free tier, which 403s Claude models — top up credits (Vercel → AI Gateway; ~$0.50–1.00/day expected); (2) install the Inngest integration from the Vercel Marketplace, redeploy so its env vars land, then Inngest dashboard → apps → sync `https://daily-delta-pearl.vercel.app/api/inngest` → Invoke `digest-daily`. `npm run pipeline` is the no-Inngest fallback trigger. Known wart, deliberate: re-running the same day replaces the edition but bumps carried items' `carry_count` again. **Signed off 2026-09-20 after one clean production run** (2026-09-20-daily: ok, $0.44, sonnet valid attempt 1, x_search live with 7 threads, r/LocalLLaMA + Bluesky 403 from Vercel egress — watch across runs). Tiffany chose to fold the remaining two review runs into step 4's untouched week: the cron editions get the same §4 read-through daily, and the Cowork tasks stay until that week passes, so the kill point's substance is preserved. X was enabled during this step (XAI_API_KEY + x-search source), reversing §7.2's ship-without decision early — her call as owner; tool fees bill on the xAI console, not runs.cost_usd.

---

## [ ] 4 — Schedule it

Turn on the Inngest cron: `30 10 * * 1-5` daily, `0 11 * * 0` weekly. Note the DST trap in PRD §7 — those are 6:30/7:00 Eastern during EDT and shift an hour when EST starts in November.

Source health per `SOURCES.md`: per-source status codes into `runs`, and any source failing three consecutive runs named once in the footer.

**This is the actual finish line.** Everything before it is preparation for being able to trust it.

**Stop after:** a full week of untouched runs. Then — and only then — she deletes the two Cowork scheduled tasks. Not earlier; she'd be without a digest during the switch.

**Notes:** Code done, committed (4c74064). Cron added to both functions as a second trigger alongside the manual event: `TZ=America/New_York 30 6 * * 1-5` daily, `0 7 * * 0` weekly — Inngest's TZ-aware cron is PRD §7's "timezone-aware" option, so the November DST shift changes nothing; PRD §7 now records the resolved form as the spec. Source health: per-source status codes were already landing in `runs.sources_ok`/`sources_bad` (step 3); new `src/pipeline/health.ts` adds the footer rule — a source whose failure streak reaches **exactly** three consecutive recorded runs is named once in `footer_note`, not re-named on run four (recover and fail three fresh runs → named again). The streak counts runs that recorded source outcomes (daily and weekly both fetch); a run that died before `closeRun` recorded nothing and doesn't count. Wired in both the Inngest path (own durable step) and the CLI fallback. Verified read-only against prod: only one recorded fetch pass exists so far, so the note is correctly null; `localllama` and `bsky` were 403 in that run — if they fail Monday and Tuesday too, Tuesday's edition names them, which will be the rule's first live test. Deployed 2026-09-20 (`npx vercel --prod`, run by Tiffany — sandbox can't). **Sync wart found and worked around, not yet fixed:** the Inngest Vercel integration's auto-sync hits the deployment-specific URL (`daily-delta-<hash>-…vercel.app`), which Vercel deployment protection 401s — every auto-sync has failed this way (visible under Unattached Syncs). The app is attached via the public `daily-delta-pearl` alias instead, so a deploy that changes function config (like this one) silently doesn't register until someone clicks **Resync** on the app in the Inngest dashboard. Done for this deploy; both functions verified showing the cron trigger alongside the event. Durable fix, needs her account access: Vercel → daily-delta → Settings → Deployment Protection → generate a "Protection Bypass for Automation" secret, paste it into the Inngest Vercel integration's settings for this project — then auto-sync works and the resync click stops being a thing to remember. **Deploy workflow changed 2026-09-20 (after the patch session):** the repo now lives at `github.com/Tiffany8/daily-delta` (private; it had never been pushed anywhere) and the Vercel project is git-connected — a push to `main` deploys production, replacing hand-run `npx vercel --prod`. First git deploy: `c195a38` (the Delta rename), verified live on `daily-delta-pearl`. Two Inngest integration configs exist on the Vercel team; the all-projects marketplace one serves this project, the other is scoped to `linecoach` — both correct, touch neither. The protection-bypass secret paste above is still the one outstanding click. **First cron firing (Sunday 2026-09-20, 7:00am) failed and forced two fixes the same morning.** The cron itself worked — queued at 7:00:00 exactly. The weekly select call did not: three attempts each killed at Vercel's 300s default (`FUNCTION_INVOCATION_TIMEOUT`). Fix 1, `maxDuration = 800` (8fde162, Pro's Fluid ceiling): the rerun's select attempt then consumed the full 800s and still didn't finish — one generation carrying items + diagram SVG + 5 quiz + task doesn't reliably fit any ceiling, and the daily's own near-miss that night (one 504, one pass) shows several-fold gateway throughput variance. Fix 2, the real one (ebead71): **weekly select split into two model calls** — selection unchanged, then diagram/quiz/task written from the selection in its own durable steps, same validate-and-retry contract, 20k output cap bounding worst-case wall time. PRD §7 records the amendment. With the split, the weekly went through first try: `2026-09-20-weekly` published 9:54am, 4 items, diagram, 5 quiz, task, $0.55, both passes attempt 1. Operational scar tissue from the recovery, all self-healed or cosmetic: a Rerun double-click raced two runs (one cancelled), and two `runs` rows carry misleading error text from broad `failOpenRuns`/manual sweeps — `closeRun` overwrites by id, which is why the surviving run's row reads `ok` despite being swept mid-run. Lesson for step 5+: anything that sweeps `status='running'` rows must exclude runs that are actually alive. The untouched week now runs Monday 2026-09-21 through Sunday 2026-09-28 (today's weekly needed hands, so it doesn't count); tick the box after that week, and only then delete the two Cowork tasks. **Patch 2 applied 2026-09-21** (feedback from the first real daily + weekly; the patch arrived in chat, no file to delete). (1) Quiz position bias fixed in code: MC questions now return `correct` + `distractors`, and `src/pipeline/quiz.ts` places the answer with a deterministic seeded shuffle spreading correct slots across the quiz; the stored schema stays `options`/`answer`, so fixtures and reader are untouched. Validator warns on the longest-option tell; the prompt now requires distractors as long and specific as the answer. (2) Policy Assistant tic: the personal hook in `why_it_matters` is optional now, a validator-enforced cap allows at most one item per digest naming Policy Assistant (new items only — carried items can't fail a run the model can't fix), and `PROFILE.md`'s Confirmed section became five rotating contexts. **The patch's draft contexts were edited per its own instruction:** kept the repo's verified facts where the draft diverged — product list stays Prise/ProxyFlow/CareIntel Lite/Sis (draft said Stashed, Capsule, Sparkles — add them if real), and Policy Assistant keeps the human-support-agents description from 6a9d0cd rather than the draft's "agent copilot" wording. (3) Primers are a required per-item judgment recorded in `run_log`; daily primers render collapsed ("What's X?"), weekly open. Dailies may carry one diagram on the item whose prose it replaces (`item.diagram: {alt, caption, svg}`); PRD §4.1 amended. Runs record `primers: n, diagrams: n` in notes (new items only). (4) Skills map: recorded under step 7 as a pipeline input, not built — depends on step 5's `verified` states. **The untouched-week clock:** this deploy changes pipeline behavior, so Monday's pre-patch edition is the last old-code run; her call whether the week restarts from Tuesday's run or stands — the reliability question the week answers is about the schedule firing, which this patch doesn't touch. **Week 1 verdict (2026-09-27): dailies 5/5 on the cron, all ok — the weekly failed again.** Sunday 7:00am fired on time and died at the 800s ceiling twice on the *first-pass* select call, which takes ~2min on a normal day — a hung upstream connection, the failure mode the 9/20 split couldn't see (that one was legit-long output; this one is a socket that never comes back). Fix (c926325): client-side `AbortSignal` deadline on every model call — 300s default, 600s select/extras, 200s slack under the ceiling — so a hang becomes a fast retriable step error and Inngest's retry gets a fresh connection. Proven the same morning: the 11:41am rerun hit the 600s deadline once (206 to Inngest, not 504), retried clean, and published `2026-09-27-weekly` at 11:06am ET ($0.72). The hang has now appeared 2026-09-20 ~00:12 (daily, rescued by retry), 09-27 07:00 ×2–3, and 09-27 ~10:44 — roughly 1 in 10 model calls' invocations on current evidence, so the deadline isn't insurance, it's load-bearing. Weekly untouched-streak restarts toward 2026-10-04; dailies' clean week stands. **Status check 2026-10-16: not clean — and the 9/27 diagnosis was wrong.** Since 9/27, 4 of 18 scheduled runs published nothing: weeklies 10/04 and 10/11, dailies 10/08 and 10/14, each dying ~34min in on `600s client deadline` — all three Inngest retries of the first select call ran out the clock. Another ~4 days were rescued by a retry (17–24min runs: 9/25, 10/06, 10/12, 10/15). Three hangs in a row isn't a random socket failure; it's the call itself running long. Measured with instrumented dry runs (runtime logs only live a day on Pro): **Sonnet 5 thinks adaptively by default, and its default thinking display is "omitted"** — the 10/16 select call reasoned for 304s with nothing on the wire, then wrote 16.6k chars in ~56s. So the deadline was killing a model that was thinking, not a hung connection, and the variance in think time decides which days fail. (Reply size did roughly double since 9/21 — `run_log` 2.0k→8.4k and climbing, primers ~3.8k from Patch 2 — but writing the reply takes under a minute, so it isn't the cause. `run_log` growth is still worth capping later; it's a prompt change, her call.) Fix: `callModel` streams, and select/extras request `thinking: {type: "adaptive", display: "summarized"}` via gateway `providerOptions` — visibility only, same thinking, same bill (verified the gateway passes it through). Measured on a real select: 1,986 reasoning deltas across a 283s think, **longest gap 6.1s**, valid on attempt 1, $0.68. That makes silence a reliable hang signal: a **120s idle** deadline catches a dead socket (~20× the measured gap), and the total deadline (raised 600→720s for select/extras, 80s under the 800s ceiling) only caps genuine slowness. Errors now say which happened, with chars received and elapsed, so the next failure diagnoses itself. Not verified live: the weekly extras call (same model and option, untested path). Not changed: effort (default `high`) — lowering it would bound think time but trades judgment, so it's her call if think time alone starts exceeding 720s. **Untouched week restarts from the first cron after this deploys.** Also: `localllama` was named in the 10/16 footer — the three-strike rule's first live firing, as specified. Fix deployed 2026-10-16 (push of 400a317). Same day, her calls: keep thinking at the default depth (don't lower effort); and **step 5 goes ahead while the untouched-week clock runs** — the box here still ticks only after a clean week, and only then do the Cowork tasks go. A step-5 deploy that changes the select stage counts as touching the pipeline, so note it against the week when it lands. Also fixed that day: the daily's "Still open" rows were bare titles (the mockup draws them as links, the build had dropped it) — each now opens in place to the full carried item, sources included.

---

## [ ] 5 — State sync

Thumbs (with the three reasons), Done, Keep, Remove writing to `item_state`. The select stage reads thumbs as ranking signal, honouring the exploration floor in PRD §8.0b. The 60-day expiry sweep.

This is when the filter starts learning. Everything before it is a static pipeline.

**Stop after:** a tap on her phone visibly changes `item_state`.

**Notes:**

---

## [ ] 6 — PWA and push

Manifest, service worker, offline caching of the last ~10 editions, the first-run screen (`design/first-run.html`), web push at ~6:30am Eastern.

Two hard iOS constraints from PRD §9.2 that shape the UX: push only works once it's on the home screen, and the permission prompt must be triggered by a tap. Detect `display-mode: standalone` before offering notifications.

One push per edition, body is the top headline. **No badge, ever.** A failed push writes to `runs.notes` and never blocks the run.

**Stop after:** it's on her home screen and a notification arrived.

**Notes:**

---

## [ ] 7 — Weekly

Diagram with explicit `mode` (`week` vs `concept`), five-question quiz, the task. Short answers get a model call that grades and explains why — that needs a small authenticated API route, the same piece of work as step 5.

**Skills map (Patch 2): build it here, and only as a pipeline input, never a destination.** It earns its place only if the pipeline reads it: the quiz weights toward concepts `seen`/`acted` but not `verified` and resurfaces verified ones on a widening interval (spaced repetition); a verified concept doesn't get a primer again, one that just failed a quiz does; a `shift` in an area with nothing verified outranks a fifth item in a dense area. The reflective "what I learned this quarter" view then falls out for free as a *view of data the pipeline already maintains* — not a document anyone writes or looks at out of obligation. Depends on step 5's `verified` states flowing back from the quiz; that's why it isn't built yet.

**Stop after:** one real Sunday edition.

**Notes:**

---

## [ ] 8 — Admin, if worth it

`/admin` for editing `pipeline_docs` and viewing `runs`. PRD §13 flags this as genuinely optional — editing `prompts/` in git and re-seeding on deploy is fine and is one less surface. Ask her before building it.

**Notes:**

---

## Verify once, early

Probed from a sandbox with narrower egress than Vercel. Re-check and update `SOURCES.md`:

- `github.com` release feeds and `github.com/trending` — 403 from the probe environment, likely fine from Vercel. Worth real effort; a release feed is the cleanest `shipped[]` source there is.
- `public.api.bsky.app` — connection dropped twice, needs no auth, probably egress.
- `buttondown.com/ainews/rss` — resolves, but its latest entry says "We have moved!!". Find the new URL or drop it.

## Deferred on purpose

- **X/Twitter.** PRD §7.2 — priced and decided against for v1. Willison, HN and The Zvi already function as X aggregators at about a day's lag, and §2 says this isn't real-time. Revisit after a month with data from the run log.
- **Audio.** Out of scope. `digests.audio_url` costs nothing to leave room for.
- **Web-wide convergence via Exa/Parallel.** Convergence is Hacker-News-shaped today. Worth doing, not first.
