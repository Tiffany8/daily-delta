# Diff (née Delta) v2 — standing instructions

A personal AI/engineering digest for one reader. A scheduled pipeline writes one JSON digest per weekday; a PWA renders it. Built after v1 shipped and ran two weeks as a Cowork scheduled task, then failed on reliability.

## How to work in this repo

1. **`PRD.md` is the spec.** Read it before writing code. §4 (content rules) was arrived at through two weeks of real dissatisfaction with real output — do not re-derive it, do not improve it on first pass, do not treat it as suggestions.
2. **`BUILD.md` is where we are.** It has eight steps with stop conditions. Do the next unchecked one, stop at its stop line, tick it off, and append what you learned to its Notes.
3. **One step per session unless told otherwise.** Each step is separately reviewable. Stopping is the feature.
4. If the user says "next" or "continue" with no other instruction, that means: read `BUILD.md`, do the next unchecked step, stop.

## Authoritative files

| File | Holds |
|---|---|
| `PRD.md` | The spec. Schema §6, design tokens §9.5, build order §10 |
| `BUILD.md` | Progress and stop conditions |
| `prompts/PIPELINE_PROMPT.md` | The select+write **model** prompt — judgment only, no tooling |
| `prompts/SOURCES.md` | ~35 sources with probe status, the selection filter, the signal rules |
| `prompts/PROFILE.md` | The only facts about her work the digest may assert |
| `design/` | Eight static mockups. **Reference, not code to copy** — inline-styled by the tool that made them. Take the values, ignore the structure. `PRD.md` §9.5 wins on any disagreement |
| `fixtures/digests/` | Nine real v1 editions — schema of record and test fixtures |

## Standing rules

- **No agent loop.** The pipeline is ordinary code calling model APIs at fixed points. If a design has a model deciding which tool to call next, it's the wrong design here.
- **No badge, no unread count, no streak, no red dot.** An unread count is the stated failure mode of the entire project.
- **No downvote, no dismiss.** Thumbs-up only — PRD §8.0a. The reasoning matters more than the rule.
- **Never coerce a fixture to make an import pass.** Report what didn't validate. The fixtures span a v1.0 → v1.1 schema change and that's deliberate.
- **`PROFILE.md` being thin is normal and fine.** Write conditionally when a fact isn't there. Never block on it, never prompt her to fill it in.
- **Don't route around a Cloudflare challenge with a headless browser.** Two sources sit behind one; both are covered indirectly. A scheduled job that depends on solving a bot challenge fails at 6am for reasons nobody remembers.
- **The warm Lab Notebook palette is for editorial, never product UI.** The DotTif brand guide reserves it for blog content; Delta uses Scientific Clarity (PRD §9.5).
- **Reliability is the product requirement.** v1's digest was good and arrived 80% of the time, which was worse than useless. When reliability and features conflict, reliability wins.

## Environment

Vercel (Next.js App Router, hosting) · Supabase (Postgres, Auth, Storage) · Inngest (cron + durable steps) · Vercel AI Gateway (model calls). All three accounts exist. Keys and where to get them: `KICKOFF.md`.

Function duration is not a constraint — Vercel Fluid compute defaults to 300s, and each Inngest step is its own invocation. Don't architect around a timeout that doesn't exist.
