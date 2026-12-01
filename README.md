# Delta v2

A personal AI/engineering digest for one reader. A scheduled pipeline writes one
JSON digest per weekday; a PWA renders it. `PRD.md` is the spec, `BUILD.md` is
where the build is, `CLAUDE.md` is how to work here.

**Live:** https://daily-delta-pearl.vercel.app (Vercel project `daily-delta`,
Supabase project `vhidtzwftcrvsbbbmfho`, us-east-1)

## Access model (PRD §13.2 — decided at step 1)

**RLS is enabled on every table with no policies.** Nothing is readable or
writable through PostgREST or the anon key; every query goes through server
code (Next.js server components, Inngest functions, the scripts) holding the
pooled Postgres connection in `DATABASE_URL`. Single reader, no tenancy model,
one credential to protect.

## Reader auth (PRD §13.1 — decided at step 5)

**One passphrase in `DELTA_PASSPHRASE` (≥ 8 chars), exchanged at `/login` for
a signed httpOnly cookie** (HMAC of a fixed label keyed by the passphrase, 400
days). Not a Supabase magic link: on iOS the installed PWA has its own cookie
jar, separate from Safari, and an emailed link opens in Safari — so a magic
link could never sign in the home-screen app. Sign in once inside the
installed app and once in any browser you use. Changing the passphrase signs
every device out. Reading stays public; only state writes (`POST /api/state`:
thumbs, Done, Keep, Remove, seen, kept note) require the cookie, and they
only ever update existing `item_state` rows — the pipeline creates them.

Connection detail: the app uses the **transaction pooler**
(`aws-0-us-east-1.pooler.supabase.com:6543`, user `postgres.<ref>`) because the
direct host is IPv6-only. `?sslmode=require` in `DATABASE_URL` is stripped by
`src/lib/db.ts` and applied as `ssl: {rejectUnauthorized: false}` — pg treats
the URL param as verify-full and rejects the pooler's cert.

## MCP server (`/api/mcp`)

Exposes Diff to any MCP client (Claude Code, Codex, Cursor, …). Code: `src/mcp/server.ts` (tools, resource, prompt),
`app/api/mcp/route.ts` (transport + auth).

| Tool | Returns |
|---|---|
| `search` | Short rows of items and shipped lines matching every keyword |
| `get_item` | One item in full: primer, sources, change steps with before/after |
| `get_edition` | A whole edition by id, or the latest daily/weekly |
| `recent_changes` | Shipped lines (releases, deprecations, API changes) from the last N days |
| `what_to_try` | Items with change steps not yet done, plus the profile |
| `get_kept` | The Kept shelf with notes |
| `get_skills_map` | Concepts by state (seen / acted / verified / missed), counts only |
| `get_profile` | PROFILE.md, everything Diff knows about the reader's work |
| `mark_done` | **Write.** Same as the reader's Done button: stops the carry, concept counts as acted on |
| `keep` | **Write.** Same as Keep, with an optional one-line note (≤ 280 chars) |
| `log_work_update` | **Write.** A dated note on current work (≤ 280 chars) that the morning run reads |
| `list_work_updates` | The unexpired notes: exactly what the next run sees |
| `forget_work_update` | **Write.** Delete one note |

Writes go through `parseOp`/`applyOp` (`src/lib/state.ts`), the reader's own
validation and SQL, so an MCP call can do nothing a tap can't. There is
Work updates (`work_updates`, migration `20261201000000`) are the one write
the pipeline reads: the select stage gets up to 10 unexpired notes beside
PROFILE.md. They steer selection and may be referred to conditionally ("you
mentioned…") but are never asserted as fact, and they expire after 21 days. A
fact worth keeping belongs in PROFILE.md. The read is fail-soft: if it errors,
the run proceeds without the section. With no notes the prompt is unchanged.

There is deliberately no thumb tool (an inferred thumb would feed selection with taste
the reader never expressed) and no quiz tool (self-graded answers would
inflate "verified").

Also a `diff://profile` resource and a `practice` prompt. Tools work in every
client; prompts and resources depend on the client (Claude Code lists the
prompt as `/mcp__diff__practice`), which is why the profile is a tool too.

Streamable HTTP, stateless (a fresh server per request), plain-JSON replies.
**Auth is a bearer token per device (≥ 24 chars):** `DIFF_MCP_TOKEN`, plus any
`DIFF_MCP_TOKEN_<NAME>` (e.g. `DIFF_MCP_TOKEN_WORK`). They are separate from the
reader passphrase. Removing one env var and redeploying revokes that device
alone; with none set, every call is 401. Every token can read everything the
tools expose and use every write tool.
Generate one with `openssl rand -base64 32`, set it in Vercel, then:

    # Claude Code
    claude mcp add --transport http --scope user diff \
      https://<deployment>/api/mcp --header "Authorization: Bearer <token>"

    # Codex (reads the token from the environment at connect time)
    codex mcp add diff --url https://<deployment>/api/mcp \
      --bearer-token-env-var DIFF_MCP_TOKEN

claude.ai / Claude Desktop custom connectors don't take a header; they want
OAuth, which isn't built.

## Pipeline (build step 3)

Ordinary code calling model APIs at fixed points — no agent loop:

```
fetch → extract → select+write → validate → carry → persist    (notify: step 6)
```

- **Inngest** (`src/inngest/digest.ts`, served at `/api/inngest`): one function
  per kind, every source its own durable step, every model call retried.
  Fetch and extract run per-source inside one step so step state stays small.
- **Models** via Vercel AI Gateway: `EXTRACT_MODEL` (default
  `anthropic/claude-haiku-4.5`) and `SELECT_MODEL` (default
  `anthropic/claude-sonnet-5`). Auth: `AI_GATEWAY_API_KEY`, or the deployment's
  OIDC token when unset.
- **Rules** live in `pipeline_docs`, seeded from `prompts/` by
  `npm run seed:docs` (git stays the source of truth; re-seed on deploy).
- `validateDigest()` (`src/lib/validate.ts`) gates every write; failures are
  fed back to the select model up to twice, with the error text (PRD §6.1).
  URL grounding is checked in code: a cited URL must appear in the fetched
  material.

## Commands

```
npm run dev          # reader on localhost
npm run validate     # validate fixtures (dry run)
npm run import       # import fixtures into $DATABASE_URL
npm run seed:docs    # prompts/*.md + PRD.md → pipeline_docs
npm run pipeline -- --dry-run   # full pipeline run, prints digest, writes nothing
npm run pipeline     # real run without Inngest (fallback; the durable path is Inngest)
```

Deploys go through the Vercel CLI (`vercel --prod`); there is no git remote.
