import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getEdition, getKeptItems, getLatestDaily, getLatestWeekly } from "@/lib/queries";
import { getConcepts } from "@/lib/skills";
import type { Digest, Item } from "@/lib/digest";

// Diff as an MCP server (BUILD "Ideas": an MCP server for Diff). Claude —
// Code, desktop, claude.ai — connects and gets *her* history and taste: what
// Diff said, what she kept, what she's acted on but not proven. Not article
// fetching; any session can search the web.
//
// Slice 1 is read-only. Writes (mark done, add_work_update) wait on the
// design question in BUILD.md: a work update would be a second trusted source
// beside PROFILE.md.
//
// An MCP server offers three things, and Diff uses all three:
//   tools     — functions the model decides to call ("search what Diff said about X")
//   resources — documents the client can attach by URI (PROFILE.md)
//   prompts   — templates the *user* picks from a menu ("practice session")

/** An item trimmed to what a reader needs: no SVG, no thumbnail data URI, no pipeline plumbing. */
function compactItem(it: Item, edition?: string) {
  const a = it.action;
  return {
    id: it.id,
    edition: edition ?? it.first_seen,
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

function compactEdition(id: string, number: number, d: Digest) {
  return {
    id,
    number,
    kind: d.type,
    date: d.date,
    items: d.items.map((it) => compactItem(it, id)),
    shipped: d.shipped?.map((s) => ({ line: s.line, sources: s.sources })) ?? [],
    footer_note: d.footer_note,
    ...(d.type === "weekly" ? { task: d.task ?? null } : {}),
  };
}

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

export function buildServer(): McpServer {
  const server = new McpServer(
    { name: "diff", version: "0.1.0" },
    {
      // Sent to the client on connect; Claude reads it before deciding which tool to use.
      instructions:
        "Diff is Tiffany's personal AI/engineering digest: one edition each weekday plus a weekly. " +
        "These tools read her history with it: what Diff published, what she kept, which concepts she has seen, acted on or proven. " +
        "Use them for questions about what she has read or should practise; use web search for news Diff never covered. " +
        "Facts about her work come only from the profile resource. Never infer more than it says.",
    }
  );

  server.registerTool(
    "get_latest_edition",
    {
      title: "Latest edition",
      description: "Today's (most recent) daily Diff edition, or the latest weekly. Items with why-it-matters, sources and suggested actions.",
      inputSchema: { kind: z.enum(["daily", "weekly"]).default("daily") },
      annotations: { readOnlyHint: true },
    },
    async ({ kind }) => {
      const e = kind === "weekly" ? await getLatestWeekly() : await getLatestDaily();
      return e ? json(compactEdition(e.id, e.number, e.data)) : json({ error: `no ${kind} edition yet` });
    }
  );

  server.registerTool(
    "get_edition",
    {
      title: "Edition by id",
      description: "One edition by id, e.g. '2026-11-30-daily' or '2026-11-29-weekly'.",
      inputSchema: { id: z.string().regex(/^\d{4}-\d{2}-\d{2}-(daily|weekly)$/) },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const e = await getEdition(id);
      return e ? json(compactEdition(e.id, e.number, e.data)) : json({ error: `no edition ${id}` });
    }
  );

  server.registerTool(
    "search_items",
    {
      title: "Search Diff's history",
      description:
        "Search every item Diff has published (headline, why it matters, concept, primer, action steps) by keyword. " +
        "Newest first. Use for 'what did Diff say about X' or 'anything on X lately'.",
      inputSchema: {
        query: z.string().min(2).max(100),
        since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("only editions on or after this date"),
        limit: z.number().int().min(1).max(25).default(10),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, since, limit }) => {
      // Search text is assembled from the reader-facing fields only, so a match
      // inside an SVG or a URL doesn't count.
      const { rows } = await pool.query(
        `select it.item, d.id as edition, s.kept, s.mastery
         from item_state s
         join digests d on d.id = s.first_seen
         cross join lateral (
           select i as item from jsonb_array_elements(d.data->'items') i
           where i->>'id' = s.item_id limit 1
         ) it
         where not s.removed
           and ($2::date is null or d.date >= $2::date)
           and concat_ws(' ',
                 it.item->>'headline', it.item->>'why_it_matters', it.item->>'concept',
                 it.item->'primer'->>'term', it.item->'primer'->>'text',
                 it.item->'action'->>'target', it.item->'action'->>'steps',
                 it.item->'action'->>'highlights'
               ) ilike '%' || $1 || '%'
         order by d.date desc
         limit $3`,
        [query, since ?? null, limit]
      );
      return json(rows.map((r: any) => ({ ...compactItem(r.item, r.edition), kept: r.kept, her_state: r.mastery })));
    }
  );

  server.registerTool(
    "get_kept",
    {
      title: "Kept shelf",
      description: "Items she chose to keep, most recently kept first, with her one-line note on why when she wrote one.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => json(await getKeptItems())
  );

  server.registerTool(
    "get_skills_map",
    {
      title: "Skills map",
      description:
        "Concepts Diff has taught, each with her state: seen, acted (did the suggested change but never quizzed), " +
        "verified (answered correctly), missed (answered wrong since). 'due' means a spaced review is due.",
      inputSchema: { state: z.enum(["seen", "acted", "verified", "missed"]).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ state }) => {
      const cs = await getConcepts();
      return json(
        cs
          .filter((c) => !state || c.state === state)
          .map((c) => ({ name: c.name, topic: c.topic, state: c.state, due: c.due, items: c.items }))
      );
    }
  );

  server.registerTool(
    "what_to_try",
    {
      title: "What to try next",
      description:
        "Things she learned recently but hasn't proven: concepts seen, acted on, missed or due for review, " +
        "each with the hands-on 'change' steps Diff suggested. Pair with the profile resource to pick one relevant to her work now.",
      inputSchema: { limit: z.number().int().min(1).max(10).default(5) },
      annotations: { readOnlyHint: true },
    },
    async ({ limit }) => {
      // Missed first (a known gap), then acted-but-unproven, then due, then merely seen.
      const order = { missed: 0, acted: 1, seen: 3, verified: 4, unseen: 5 } as const;
      const rank = (c: { state: keyof typeof order; due: boolean }) => (c.due && c.state === "verified" ? 2 : order[c.state]);
      const pool_ = (await getConcepts()).filter((c) => c.state !== "verified" || c.due).sort((a, b) => rank(a) - rank(b));
      const out = [];
      for (const c of pool_) {
        const ids = c.items.map((i) => i.id);
        const { rows } = await pool.query(
          `select it.item, d.id as edition from item_state s
           join digests d on d.id = s.first_seen
           cross join lateral (
             select i as item from jsonb_array_elements(d.data->'items') i where i->>'id' = s.item_id limit 1
           ) it
           where s.item_id = any($1::text[]) and it.item->'action'->>'kind' = 'change'
           order by d.date desc limit 1`,
          [ids]
        );
        if (!rows[0]) continue;
        out.push({ concept: c.name, topic: c.topic, state: c.state, due: c.due, item: compactItem(rows[0].item, rows[0].edition) });
        if (out.length >= limit) break;
      }
      return json(out);
    }
  );

  // PROFILE.md is a resource, not a tool: it's a document the client can pin
  // into context, and the only source of facts about her work.
  server.registerResource(
    "profile",
    "diff://profile",
    {
      title: "Tiffany's profile",
      description: "The only facts about her work Diff may assert. Anything not here: phrase conditionally.",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const { rows } = await pool.query(`select markdown from pipeline_docs where key = 'profile'`);
      return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: rows[0]?.markdown ?? "(no profile)" }] };
    }
  );

  // A prompt is a user-invoked template; in Claude Code it shows up as
  // /mcp__diff__practice. It doesn't call tools itself. It tells Claude which to call.
  server.registerPrompt(
    "practice",
    {
      title: "Practice session",
      description: "Pick one recent thing from Diff worth trying in your work now, and walk through it.",
      argsSchema: { focus: z.string().optional().describe("optional: a project or area to aim at, e.g. 'Policy Assistant'") },
    },
    ({ focus }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Run a short practice session from my Diff history.",
              "1. Call what_to_try, and read the diff://profile resource.",
              `2. Pick ONE item that fits my work now${focus ? ` (aim at: ${focus})` : ""}. Say why in two sentences, using only what the profile states. Hedge anything else.`,
              "3. Walk me through its change steps against my actual code or setup in this session, one step at a time.",
              "4. When I've done it, ask me one check question about the concept.",
            ].join("\n"),
          },
        },
      ],
    })
  );

  return server;
}
