// The optional X source (PRD §7.2, decided out of v1 — enabled 2026-09-20 by
// adding XAI_API_KEY). One direct api.x.ai Responses call with the x_search
// agent tool; the AI Gateway cannot route this tool, hence the direct call.
// No key → skipped cleanly, recorded as neither ok nor bad.
//
// Spend honesty: x_search bills per POST FETCHED (from 2026-09-21), and the
// API exposes no per-post cap. The controls here are max_tool_calls, a
// two-day date window, and a prompt that asks for the significant threads,
// not exhaustive coverage. Tool fees appear on the xAI console, not in the
// response, so runs.cost_usd does NOT include them — the run notes say so.

// Default verified against this account's /v1/models on 2026-09-20 — the
// fast tiers aren't on the list, and token cost is noise next to tool fees.
const XAI_MODEL = process.env.XAI_MODEL ?? "grok-4.6";
const X_MAX_TOOL_CALLS = Number(process.env.X_MAX_TOOL_CALLS ?? 3);

export interface XSearchResult {
  status: number | "skipped";
  text: string;
  error?: string;
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/** Only the final assistant message and its citations. The payload also
 *  carries "reasoning" items whose text includes pre-search speculation with
 *  plausible-looking URLs — that must never reach the grounding corpus. */
function collectText(payload: any, out: string[], urls: Set<string>): void {
  for (const item of payload?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const c of item.content ?? []) {
      if (typeof c?.text === "string") out.push(c.text);
      for (const a of c?.annotations ?? []) {
        if (typeof a?.url === "string") urls.add(a.url);
      }
    }
  }
  for (const c of payload?.citations ?? []) {
    if (typeof c === "string") urls.add(c);
    else if (typeof c?.url === "string") urls.add(c.url);
  }
}

// A post's ID is a Twitter snowflake: the top bits are milliseconds since
// the Twitter epoch, so the publish date is computed, not reported. Until
// 2026-10-16 the reply carried no per-post date, and the select stage —
// correctly, per the sourcing rule — declined every X post in every run.
const TWITTER_EPOCH_MS = 1288834974657n;
export function snowflakeDate(id: string): string | null {
  try {
    const ms = Number((BigInt(id) >> 22n) + TWITTER_EPOCH_MS);
    return ms > Date.UTC(2010, 10) && ms < Date.now() + 86_400_000 ? new Date(ms).toISOString().slice(0, 10) : null;
  } catch {
    return null;
  }
}

/** Stamp every post URL with its computed date: "… /status/123 (posted 2026-10-15)". */
export function datePosts(text: string): string {
  return text.replace(/(https?:\/\/(?:x|twitter)\.com\/\w+\/status\/(\d+))/g, (url, _u, id) => {
    const d = snowflakeDate(id);
    return d ? `${url} (posted ${d})` : url;
  });
}

export async function xSearch(): Promise<XSearchResult> {
  const key = process.env.XAI_API_KEY;
  if (!key) return { status: "skipped", text: "" };

  const body = {
    model: XAI_MODEL,
    max_tool_calls: X_MAX_TOOL_CALLS,
    input: [
      {
        role: "user",
        content:
          "Search X for the significant conversations among AI engineers and researchers from the last two days. Cover, as separate searches only if needed: (1) Claude / Anthropic / Claude Code, (2) agents, evals, LLM engineering practice, (3) notable new tools, repos, or companies people are actually adopting or arguing about. Report the DISTINCT significant discussions — not exhaustive coverage. For each: what is being claimed or argued, who is saying it (handle), how much traction it has, and the post URL. Facts only, no editorializing. Skip routine product marketing and engagement bait.",
      },
    ],
    tools: [
      {
        type: "x_search",
        from_date: isoDaysAgo(2),
        to_date: isoDaysAgo(0),
      },
    ],
  };

  try {
    let res = await fetch("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(240_000),
    });
    if (res.status === 400) {
      // a young API — if max_tool_calls is the complaint, go without the cap
      const errText = await res.text();
      if (/max_tool_calls/i.test(errText)) {
        const { max_tool_calls: _drop, ...rest } = body as any;
        res = await fetch("https://api.x.ai/v1/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify(rest),
          signal: AbortSignal.timeout(240_000),
        });
      } else {
        return { status: 400, text: "", error: errText.slice(0, 300) };
      }
    }
    if (!res.ok) return { status: res.status, text: "", error: (await res.text()).slice(0, 300) };

    const payload = await res.json();
    const chunks: string[] = [];
    const urls = new Set<string>();
    collectText(payload, chunks, urls);
    const citations = [...urls].filter((u) => /(^https?:\/\/)(x\.com|twitter\.com)\//.test(u));
    const text = [
      chunks.join("\n").trim(),
      citations.length ? `\nCITED POSTS:\n${citations.join("\n")}` : "",
    ]
      .join("\n")
      .trim();
    if (!text) return { status: 0, text: "", error: "empty response payload" };
    return { status: 200, text: datePosts(text).slice(0, 48_000) };
  } catch (e) {
    return { status: 0, text: "", error: String(e).slice(0, 200) };
  }
}
