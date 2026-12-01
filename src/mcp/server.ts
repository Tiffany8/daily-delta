import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getEdition, getKeptItems, getLatestDaily, getLatestWeekly } from "@/lib/queries";
import { getConcepts, type ConceptRow } from "@/lib/skills";
import type { Digest, Item } from "@/lib/digest";
import { applyOp, getStates, parseOp, type Op } from "@/lib/state";
import { activeWorkUpdates, addWorkUpdate, removeWorkUpdate } from "@/lib/workUpdates";

// Diff as an MCP server (BUILD "Ideas": an MCP server for Diff). Claude —
// Code, desktop, claude.ai — connects and gets *her* history and taste: what
// Diff said, what shipped, what she kept, what she's learned but not tried.
// Not article fetching; any session can search the web.
//
// Item writes are mark_done and keep. Both go through
// parseOp/applyOp, the same path as the reader's Done and Keep buttons, so
// an MCP write can do nothing a tap can't. No thumb tool: a thumb Claude
// infers is taste she didn't express, and thumbs feed selection (PRD §8.0b).
// No quiz tool: a self-graded check would inflate "verified". Work updates
// (log / list / forget) are the one write the morning run reads; see
// src/lib/workUpdates.ts for what they may and may not do.
//
// An MCP server offers three things, and Diff uses all three:
//   tools     — functions the model decides to call ("search what Diff said about X")
//   resources — documents the client can attach by URI (PROFILE.md)
//   prompts   — templates the *user* picks from a menu ("practice session")
//
// Shape: search returns short rows; get_item returns one item in full. The
// model pays for every token a tool returns, so the wide call stays narrow.

/** Every item joined to its state, content from the edition it first appeared in. */
const ITEMS = `
  select it.item, d.id as edition, d.date::text as date, s.mastery, s.kept
  from item_state s
  join digests d on d.id = s.first_seen
  cross join lateral (
    select i as item from jsonb_array_elements(d.data->'items') i
    where i->>'id' = s.item_id limit 1
  ) it
  where not s.removed
`;

/** The reader-facing text of an item, for matching. Not SVGs, not URLs. */
const ITEM_TEXT = `concat_ws(' ',
  it.item->>'headline', it.item->>'why_it_matters', it.item->>'concept',
  it.item->'primer'->>'term', it.item->'primer'->>'text',
  it.item->'action'->>'target', it.item->'action'->>'steps', it.item->'action'->>'highlights')`;

/** "prompt caching breakpoints" → ['%prompt%', '%caching%', '%breakpoints%']; every word must match. */
function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 8)
    .map((w) => `%${w.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
}

function row(it: Item, edition: string, extra: Record<string, unknown> = {}) {
  return {
    id: it.id,
    edition,
    tag: it.tag,
    topic: it.topic,
    headline: it.headline,
    action: it.action.kind,
    ...extra,
  };
}

/** One item in full, minus what no reader of JSON needs: SVG, thumbnail data URI, pipeline plumbing. */
function fullItem(it: Item, edition: string) {
  const a = it.action;
  return {
    id: it.id,
    edition,
    tag: it.tag,
    topic: it.topic,
    headline: it.headline,
    why_it_matters: it.why_it_matters,
    concept: it.concept ?? null,
    primer: it.primer ?? null,
    sources: it.sources,
    action:
      a.kind === "change"
        ? { kind: "change", target: a.target, steps: a.steps, before: a.before, after: a.after, est_minutes: a.est_minutes }
        : a.kind === "read"
          ? { kind: "read", url: a.url, highlights: a.highlights, est_minutes: a.est_minutes }
          : { kind: "none" },
  };
}

function edition(id: string, number: number, d: Digest) {
  return {
    id,
    number,
    kind: d.type,
    date: d.date,
    // carried items repeat from earlier days and sit outside the three-item cap (PRD §4)
    items: d.items.map((it) => ({ ...fullItem(it, id), carried: it.carry_count > 0 })),
    shipped: d.shipped?.map((s) => ({ line: s.line, sources: s.sources })) ?? [],
    footer_note: d.footer_note,
    ...(d.type === "weekly" ? { task: d.task ?? null } : {}),
  };
}

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

async function profileMarkdown(): Promise<string> {
  const { rows } = await pool.query(`select markdown from pipeline_docs where key = 'profile'`);
  return rows[0]?.markdown ?? "(no profile)";
}

export function buildServer(): McpServer {
  const server = new McpServer(
    { name: "diff", version: "0.4.0" },
    {
      // Sent to the client on connect; Claude reads it before deciding which tool to use.
      instructions:
        "Diff is a personal AI/engineering digest: up to three new items each weekday (plus up to four carried over, marked carried), a weekly, and a 'shipped' list of releases and deprecations. " +
        "These tools read the reader's history with it: what Diff published, what shipped, what they kept, and what they've learned but not tried. " +
        "Start with search or recent_changes (short rows), then get_item for the one you need. Use web search for anything Diff never covered. " +
        "Diff knows only what get_profile says about the reader's work. When the code in front of you disagrees with Diff, trust the code.",
    }
  );

  server.registerTool(
    "search",
    {
      title: "Search Diff",
      description:
        "Keyword search over everything Diff has published: items (headline, why it matters, concept, primer, steps) and, unless turned off, shipped lines (releases, deprecations). " +
        "Every word must appear. Newest first, short rows. Call get_item for an item's full text.",
      inputSchema: {
        query: z.string().min(2).max(100),
        since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("only editions on or after this date"),
        include_shipped: z.boolean().default(true),
        limit: z.number().int().min(1).max(25).default(10),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, since, include_shipped, limit }) => {
      const t = terms(query);
      if (!t.length) return json({ items: [], shipped: [] });
      const items = await pool.query(
        `select * from (${ITEMS}) x where ($2::date is null or x.date::date >= $2::date)
           and (select bool_and(lower(${ITEM_TEXT.replaceAll("it.item", "x.item")}) like w escape '\\') from unnest($1::text[]) w)
         order by x.date desc limit $3`,
        [t, since ?? null, limit]
      );
      const shipped = include_shipped
        ? await pool.query(
            `select d.id as edition, d.date::text as date, s->>'line' as line, s->'sources' as sources
             from digests d cross join lateral jsonb_array_elements(d.data->'shipped') s
             where ($2::date is null or d.date >= $2::date)
               and (select bool_and(lower(s->>'line') like w escape '\\') from unnest($1::text[]) w)
             order by d.date desc limit $3`,
            [t, since ?? null, limit]
          )
        : { rows: [] };
      return json({
        items: items.rows.map((r: any) => row(r.item, r.edition, { kept: r.kept, state: r.mastery })),
        shipped: shipped.rows,
      });
    }
  );

  server.registerTool(
    "get_item",
    {
      title: "One item in full",
      description: "An item's full text by id: why it matters, primer, sources, and its action (change steps with before/after, or what to read and why).",
      inputSchema: { id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,120}$/) },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const { rows } = await pool.query(`select * from (${ITEMS}) x where x.item->>'id' = $1`, [id]);
      const r = rows[0];
      return r ? json({ ...fullItem(r.item, r.edition), kept: r.kept, state: r.mastery }) : json({ error: `no item ${id}` });
    }
  );

  server.registerTool(
    "get_edition",
    {
      title: "An edition",
      description: "A whole edition: by id (e.g. '2026-11-30-daily'), or the latest daily or weekly when no id is given.",
      inputSchema: {
        id: z.string().regex(/^\d{4}-\d{2}-\d{2}-(daily|weekly)$/).optional(),
        kind: z.enum(["daily", "weekly"]).default("daily").describe("which latest edition, when no id"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id, kind }) => {
      const e = id ? await getEdition(id) : kind === "weekly" ? await getLatestWeekly() : await getLatestDaily();
      return e ? json(edition(e.id, e.number, e.data)) : json({ error: id ? `no edition ${id}` : `no ${kind} edition yet` });
    }
  );

  server.registerTool(
    "recent_changes",
    {
      title: "What shipped",
      description:
        "Releases, deprecations, API and SDK changes Diff logged, newest first (up to 30), with source URLs. " +
        "Use when reviewing a dependency bump, a model id change, or before building against an API.",
      inputSchema: {
        days: z.number().int().min(1).max(180).default(28),
        query: z.string().max(100).optional().describe("optional keywords, every word must appear"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ days, query }) => {
      const t = query ? terms(query) : [];
      const { rows } = await pool.query(
        `select d.date::text as date, s->>'line' as line,
                (select jsonb_agg(src->>'url') from jsonb_array_elements(s->'sources') src) as sources
         from digests d cross join lateral jsonb_array_elements(d.data->'shipped') s
         where d.date >= current_date - $1::int
           and (cardinality($2::text[]) = 0 or (select bool_and(lower(s->>'line') like w escape '\\') from unnest($2::text[]) w))
         order by d.date desc limit 30`,
        [days, t]
      );
      return json(rows);
    }
  );

  server.registerTool(
    "what_to_try",
    {
      title: "What to try next",
      description:
        "Hands-on items not done yet, each with its change steps (get_item has the before/after and sources). Ranked: a concept missed on a quiz first, then one due for review, then newest. " +
        "Returns the profile alongside, so you can pick what fits the reader's work, then check it against the actual code before suggesting it.",
      inputSchema: {
        days: z.number().int().min(7).max(180).default(60),
        limit: z.number().int().min(1).max(10).default(5),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ days, limit }) => {
      // Starts from items, not concepts: concepts exist only for quiz-worthy
      // items, and a non-quiz technique with change steps is still worth trying.
      const { rows } = await pool.query(
        `select x.*, ic.concept_id from (${ITEMS}) x
         left join item_concepts ic on ic.item_id = x.item->>'id'
         where x.item->'action'->>'kind' = 'change'
           and x.mastery in ('unseen', 'seen')
           and x.date::date >= current_date - $1::int
         order by x.date desc`,
        [days]
      );
      const concepts = new Map<string, ConceptRow>((await getConcepts()).map((c) => [c.id, c]));
      const rank = (c?: ConceptRow) => (c?.state === "missed" ? 0 : c?.due ? 1 : 2);
      const seen = new Set<string>();
      const picked = rows
        .filter((r: any) => !seen.has(r.item.id) && seen.add(r.item.id))
        .map((r: any) => ({ r, c: r.concept_id ? concepts.get(r.concept_id) : undefined }))
        .sort((a: any, b: any) => rank(a.c) - rank(b.c)) // stable: newest first within a rank
        .slice(0, limit)
        .map(({ r, c }: any) => ({
          ...row(r.item, r.edition),
          why_it_matters: r.item.why_it_matters,
          target: r.item.action.target,
          steps: r.item.action.steps,
          est_minutes: r.item.action.est_minutes,
          concept: c ? { name: c.name, state: c.state, due: c.due } : null,
        }));
      return json({ items: picked, profile: await profileMarkdown() });
    }
  );

  server.registerTool(
    "get_kept",
    {
      title: "Kept shelf",
      description: "Items the reader chose to keep, most recently kept first, with their one-line note on why when there is one.",
      inputSchema: { limit: z.number().int().min(1).max(50).default(20) },
      annotations: { readOnlyHint: true },
    },
    async ({ limit }) => json((await getKeptItems()).slice(0, limit))
  );

  server.registerTool(
    "get_skills_map",
    {
      title: "Skills map",
      description:
        "Concepts Diff has taught, by state: seen; acted (did the change, never checked); verified (answered correctly); missed (answered wrong since). " +
        "'due' means a spaced review is due. Names and counts only. Search a name for its items.",
      inputSchema: { state: z.enum(["seen", "acted", "verified", "missed"]).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ state }) =>
      json(
        (await getConcepts())
          .filter((c) => !state || c.state === state)
          .map((c) => ({ name: c.name, topic: c.topic, state: c.state, due: c.due, items: c.items.length }))
      )
  );

  /** Validate with the reader's own parser, apply, and report the item's state after. */
  async function write(...bodies: Record<string, unknown>[]) {
    const ops = bodies.map(parseOp);
    if (ops.some((o) => !o)) return json({ error: "invalid item id or value" });
    let changed = 0;
    for (const op of ops as Op[]) changed += await applyOp(op);
    const id = bodies[0].id as string;
    const state = (await getStates([id]))[id];
    return json(state ? { id, changed: changed > 0, state } : { error: `no item ${id}` });
  }

  server.registerTool(
    "mark_done",
    {
      title: "Mark done",
      description:
        "Mark an item done, exactly like the Done button in the reader: it stops carrying forward and its concept counts as acted on (not proven). " +
        "Call only when the reader says they did it, or confirms after you walked them through its steps. Never infer it. done=false undoes.",
      inputSchema: {
        id: z.string().describe("item id, from search, get_edition or what_to_try"),
        done: z.boolean().default(true),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, done }) => write({ op: "done", id, on: done })
  );

  server.registerTool(
    "keep",
    {
      title: "Keep",
      description:
        "Put an item on the Kept shelf (exempt from expiry), like the Keep button, optionally with a one-line note (max 280 chars) on why it was worth keeping. " +
        "A good note is past tense and says what it changed: 'adopted cache breakpoints in the protocol router'. " +
        "The note leaves the session for Diff's database: no code, secrets, customer data or anything confidential. " +
        "Call only when the reader asks. keep=false takes it off the shelf.",
      inputSchema: {
        id: z.string().describe("item id"),
        keep: z.boolean().default(true),
        note: z.string().max(280).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, keep, note }) =>
      keep && note !== undefined ? write({ op: "keep", id, on: true }, { op: "note", id, note }) : write({ op: "keep", id, on: keep })
  );

  server.registerTool(
    "log_work_update",
    {
      title: "Log a work update",
      description:
        "Save a short dated note about what the reader is working on now (max 280 chars), e.g. 'moving the protocol router's retrieval to a vector store'. " +
        "Diff's morning run reads unexpired notes to pick and frame items; it may say 'you mentioned…' but never treats a note as fact. Notes fade after 3 weeks. " +
        "The note leaves this session for Diff's database and the model that writes the digest: describe the work in general terms only. No code, names of customers or colleagues, secrets, or confidential details. " +
        "Call only when the reader asks to log something; show them the exact text you saved.",
      inputSchema: {
        text: z.string().min(3).max(280),
        context: z.string().max(40).optional().describe("which part of their work, e.g. 'Super.com, platform' or 'DotTif Labs'"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ text, context }) => json(await addWorkUpdate(text, context))
  );

  server.registerTool(
    "list_work_updates",
    {
      title: "Work updates",
      description: "The unexpired work updates, newest first: exactly what tomorrow's run will see.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => json(await activeWorkUpdates())
  );

  server.registerTool(
    "forget_work_update",
    {
      title: "Forget a work update",
      description: "Delete one work update by id (from list_work_updates), e.g. one logged by mistake or no longer true. Only when the reader asks.",
      inputSchema: { id: z.string().uuid() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => json({ id, removed: await removeWorkUpdate(id) })
  );

  // The profile is both a tool and a resource. A resource is something the
  // user attaches by hand; a tool the model can reach on its own, which is
  // what "facts come only from the profile" needs.
  server.registerTool(
    "get_profile",
    {
      title: "Reader profile",
      description: "Everything Diff knows about the reader's work. Diff asserts nothing beyond this. Anything else is phrased conditionally.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => ({ content: [{ type: "text" as const, text: await profileMarkdown() }] })
  );

  server.registerResource(
    "profile",
    "diff://profile",
    { title: "Reader profile", description: "PROFILE.md: everything Diff knows about the reader's work.", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: await profileMarkdown() }] })
  );

  // A prompt is a user-invoked template; in Claude Code it shows up as
  // /mcp__diff__practice. It doesn't call tools itself. It tells Claude which to call.
  server.registerPrompt(
    "practice",
    {
      title: "Practice session",
      description: "Pick one recent thing from Diff worth trying in the work in front of you, and walk through it.",
      argsSchema: { focus: z.string().optional().describe("optional: a project or area to aim at") },
    },
    ({ focus }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Run a short practice session from my Diff history.",
              "1. Call what_to_try.",
              `2. Look at the code or setup in this session${focus ? ` (aim at: ${focus})` : ""}, and pick ONE item whose steps actually apply here. Say why in two sentences. Hedge anything the profile and the code don't show.`,
              "3. Walk me through its change steps against the real code, one step at a time.",
              "4. When I've done it, ask me one check question about the concept.",
            ].join("\n"),
          },
        },
      ],
    })
  );

  return server;
}
