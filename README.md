# Daily Delta v2

Personal AI/engineering digest. The spec is [PRD.md](PRD.md); this README records
what the build has done so far and the decisions the PRD left open.

## Status: build order step 2 (PRD §10)

Done: schema, fixture import with validation report, all four public routes,
deployed to **https://daily-delta-pearl.vercel.app** (Supabase project
`vhidtzwftcrvsbbbmfho`, Vercel project `daily-delta`).
Production `DATABASE_URL` is the Supabase **transaction pooler**
(`postgres.<ref>@aws-0-us-east-1.pooler.supabase.com:6543`) with
`?sslmode=require` — the direct `db.<ref>` host is IPv6-only. `db.ts` strips
the sslmode param and applies TLS itself; pg would otherwise treat it as
verify-full and reject the pooler's cert.
`./scripts/provision.sh` remains as the idempotent re-provisioning path.
Not built (deliberately): pipeline, Inngest, PWA, service worker, push,
interaction (Done/thumbs/Keep/Remove/quiz grading), `/kept`, `/admin`.

## Running it

```bash
npm install
createdb daily_delta
psql -d daily_delta -f supabase/migrations/20260919000000_init.sql
npm run validate   # validation report only, writes nothing (exit 2 if errors)
npm run import     # report + import into $DATABASE_URL
npm run dev        # http://localhost:3000
```

`DATABASE_URL` defaults to `postgresql://localhost:5432/daily_delta` for local
dev. In production it's the Supabase pooled connection string; the same code
path serves both. Apply the migration to Supabase with `supabase db push` (or
paste the file into the SQL editor once).

## Routes so far

- `/` — today's daily, or the most recent one
- `/weekly` — the latest weekly (quiz renders read-only until steps 5/7)
- `/d/[id]` — any edition, with prev/next; items carry `id` anchors
- `/archive` — unexpired, unremoved items, newest first, grouped by week;
  read-only until step 5 (no Keep/Remove swipe yet)

## Decisions (PRD §13)

1. **Auth** — not needed yet; nothing writes from the client in step 1.
   Decide at step 5 (state sync) when the first authenticated route appears.
2. **RLS vs service-key-only: service-key-only.** RLS is enabled on every
   table with **no policies**, so PostgREST/anon can read nothing. All access
   goes through server code (Next.js server components, later the Inngest
   functions) over the direct Postgres connection, which bypasses RLS. The API
   surface stays trivial and there is no policy set to maintain for a
   single-user deployment.
3. **Inngest vs Workflows** — not reached (step 3).
4. **Item rendering: one `Edition` component with small per-section
   components** ([Edition.tsx](src/components/Edition.tsx)), one `ItemBlock`
   for every tag. v1's one-function renderer got unwieldy at the video cards;
   the media card is its own branch, not a tag variant.
5. **`/admin`** — not reached (step 8); leaning "edit prompts/ in git" per the PRD.

Smaller ones:

- **Edition number** ("No. 009" in the masthead) is the row's rank by date
  across all imported editions — it is computed, not stored, so it stays
  correct as v1 history or future editions arrive.
- **Import never coerces.** `digests.data` is the fixture JSON verbatim, even
  where it fails validation (the fixtures are the schema of record, PRD §6).
  The validator gates *pipeline* writes later; at import it reports.
  Run `npm run validate` to reprint the report; known findings are in the
  import notes below.
- **`digests.audio_url`** exists per §11 (not boxed out, not built).
- **Done/thumb buttons are absent** from the rendered page rather than dead —
  they arrive with state sync (step 5).
- `pipeline_docs` is created but not yet seeded from `prompts/` — that seed
  belongs to the pipeline (step 3), which is what reads it.

## Import notes (what didn't validate)

`npm run validate` is authoritative; summary of the two failing editions:

- **2026-09-15-daily** is pre-v1.1: no top-level `id` (a stray `edition:
  "daily"` key instead — the row id was derived from date+kind), no
  `quiz`/`task`/`run_log` keys, and **no `tier` on any of its 11 items**.
  One 15-word headline (hard limit is 14).
- **2026-09-17-daily** carries that same 15-word headline forward, and its
  carried list is 9 items long (v2 caps at 4 — §8).
- Warnings elsewhere: `shipped[]` entries before 09-11 lack `id`/`action`
  (pre-v1.1 shape), two 13-word headlines, carried lists over 4 on 09-14/15.

`item_state` was started fresh (28 rows, `mastery = 'unseen'`, PRD §12), with
`first_seen` from each item's first appearance and `expires_on` = that
edition's date + 60.
