// fetch — plain HTTP, no model, no browser (PRD §7). Ported from
// reference/fetch_sources.py: the UA, the link-preserving cleaner, the YouTube
// listing walk and the "recent" heuristic all carry over. A non-200 is data,
// not an exception — it goes in runs.sources_bad and the run continues.

import { SOURCES, YOUTUBE_CHANNELS, type SourceDef } from "./sources";

const UA = "Mozilla/5.0 (compatible; DailyDelta/2.0; personal digest)";
const YT_HEADERS = { "User-Agent": "Mozilla/5.0", "Accept-Language": "en-US,en;q=0.9" };
const MAX_CHARS = 48_000; // per-source cap on what the extract model sees

export interface FetchResult {
  id: string;
  /** HTTP status, 0 for a network/parse failure, or "skipped" (optional source, no key) */
  status: number | "skipped";
  /** cleaned text (html), entry lines (rss/structured), or empty on failure */
  text: string;
  error?: string;
}

async function get(url: string, headers: Record<string, string> = { "User-Agent": UA }) {
  const res = await fetch(url, {
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });
  return { status: res.status, body: res.status === 200 ? await res.text() : "" };
}

// ---- HTML → text, links kept visible as "text (url)" ----

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function cleanHtml(html: string): string {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, "");
  // keep links visible: "text (url)"
  s = s.replace(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const text = inner.replace(/<[^>]+>/g, "").trim();
    return text ? `${text} (${href})` : href;
  });
  s = s.replace(/<[^>]+>/g, "\n");
  s = decodeEntities(s);
  return s.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

// ---- RSS/Atom → "DATE | TITLE | URL\nSUMMARY" entry blocks ----

interface FeedEntry {
  title: string;
  url: string;
  date: string; // ISO date or ""
  summary: string;
}

function tagContent(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? m[1].trim() : "";
}

function stripCdata(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

export function parseFeed(xml: string): FeedEntry[] {
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  return blocks.map((b) => {
    const title = decodeEntities(stripCdata(tagContent(b, "title"))).replace(/<[^>]+>/g, "").trim();
    // Atom: <link href="..."/> (prefer rel="alternate"); RSS: <link>...</link>
    let url = "";
    const alt = b.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/i) ?? b.match(/<link[^>]*href="([^"]+)"/i);
    if (alt) url = alt[1];
    else url = decodeEntities(stripCdata(tagContent(b, "link"))).trim();
    if (!url) url = decodeEntities(stripCdata(tagContent(b, "guid"))).trim();
    const rawDate =
      tagContent(b, "pubDate") || tagContent(b, "published") || tagContent(b, "updated") || tagContent(b, "dc:date");
    let date = "";
    const t = Date.parse(rawDate);
    if (!Number.isNaN(t)) date = new Date(t).toISOString().slice(0, 10);
    const rawSummary =
      tagContent(b, "description") || tagContent(b, "summary") || tagContent(b, "content:encoded") || tagContent(b, "content");
    const summary = cleanHtml(stripCdata(rawSummary)).slice(0, 1200);
    return { title, url: decodeEntities(url), date, summary };
  });
}

function withinDays(date: string, days: number): boolean {
  if (!date) return true; // undated entries stay in — the extract model judges
  return Date.now() - Date.parse(date) <= days * 86_400_000;
}

function feedToText(xml: string): string {
  const entries = parseFeed(xml).filter((e) => withinDays(e.date, 7)).slice(0, 15);
  if (entries.length === 0) return "";
  return entries
    .map((e) => `${e.date || "undated"} | ${e.title} | ${e.url}\n${e.summary}`)
    .join("\n\n");
}

// ---- structured sources (no extract model needed) ----

function hnToText(body: string): string {
  const hits: any[] = JSON.parse(body).hits ?? [];
  return hits
    .sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
    .map(
      (h) =>
        `${String(h.points ?? 0).padStart(4)} pts | ${String(h.num_comments ?? 0).padStart(4)} c | ${
          h.created_at?.slice(0, 10) ?? ""
        } | ${h.title} | ${h.url || "https://news.ycombinator.com/item?id=" + (h.objectID ?? "")}`
    )
    .join("\n");
}

function hfPapersToText(body: string): string {
  const papers: any[] = JSON.parse(body);
  return papers
    .map((p) => {
      const pid = p.paper?.id ?? "";
      return `${p.publishedAt?.slice(0, 10) ?? ""} | ${p.paper?.title ?? p.title} | ${p.paper?.upvotes ?? 0} upvotes | https://huggingface.co/papers/${pid}\n${(p.paper?.summary ?? "").slice(0, 500)}`;
    })
    .join("\n\n");
}

function arxivToText(xml: string): string {
  return parseFeed(xml)
    .filter((e) => withinDays(e.date, 7))
    .slice(0, 20)
    .map((e) => `${e.date} | ${e.title.replace(/\s+/g, " ")} | ${e.url}\n${e.summary.slice(0, 400)}`)
    .join("\n\n");
}

function bskyToText(body: string): string {
  const posts: any[] = JSON.parse(body).posts ?? [];
  return posts
    .map((p) => {
      const handle = p.author?.handle ?? "";
      const rkey = (p.uri ?? "").split("/").pop();
      const url = handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : "";
      return `${(p.record?.createdAt ?? "").slice(0, 10)} | @${handle} | ${p.likeCount ?? 0} likes | ${url}\n${(p.record?.text ?? "").slice(0, 400)}`;
    })
    .join("\n\n");
}

// ---- YouTube channel listings (ported from fetch_sources.py) ----

function ytInitialData(html: string): any {
  const m = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return {};
  try {
    return JSON.parse(m[1]);
  } catch {
    return {};
  }
}

interface YtVideo {
  id: string;
  title: string;
  meta: string[];
}

function walkVideos(o: any, out: YtVideo[]): void {
  if (Array.isArray(o)) {
    for (const x of o) walkVideos(x, out);
    return;
  }
  if (o === null || typeof o !== "object") return;
  if (o.lockupViewModel) {
    const lv = o.lockupViewModel;
    try {
      const md = lv.metadata.lockupMetadataViewModel;
      const parts: string[] = [];
      for (const row of md.metadata.contentMetadataViewModel.metadataRows) {
        for (const p of row.metadataParts ?? []) parts.push(p.text.content);
      }
      out.push({ id: lv.contentId, title: md.title.content, meta: parts });
    } catch {
      /* partial view model — skip */
    }
  } else if (o.videoRenderer) {
    const v = o.videoRenderer;
    out.push({
      id: v.videoId,
      title: v.title?.runs?.[0]?.text ?? "",
      meta: [v.viewCountText?.simpleText ?? "", v.publishedTimeText?.simpleText ?? "", v.lengthText?.simpleText ?? ""],
    });
  }
  for (const x of Object.values(o)) walkVideos(x, out);
}

/** published within ~14 days, from "6 days ago" / "2 weeks ago" style text */
function isRecent(meta: string[]): boolean {
  const t = meta.join(" ").toLowerCase();
  if (/\b\d+ (second|minute|hour|day)s? ago/.test(t)) return true;
  const m = t.match(/\b(\d+) weeks? ago/);
  return Boolean(m && Number(m[1]) <= 2);
}

async function fetchYoutube(): Promise<FetchResult> {
  const lines: string[] = [];
  let anyOk = false;
  for (const handle of YOUTUBE_CHANNELS) {
    try {
      const { status, body } = await get(`https://www.youtube.com/${handle}/videos`, YT_HEADERS);
      if (status !== 200) {
        lines.push(`## ${handle} (status ${status})`);
        continue;
      }
      anyOk = true;
      const vids: YtVideo[] = [];
      walkVideos(ytInitialData(body), vids);
      const seen = new Set<string>();
      const unique = vids.filter((v) => v.id && !seen.has(v.id) && seen.add(v.id));
      lines.push(`## ${handle}`);
      for (const v of unique.slice(0, 12)) {
        const flag = isRecent(v.meta) ? "NEW " : "    ";
        lines.push(`${flag}${v.meta.join(" · ")} | ${v.title} | https://www.youtube.com/watch?v=${v.id}`);
      }
      lines.push("");
    } catch (e) {
      lines.push(`## ${handle} (error: ${String(e).slice(0, 120)})`);
    }
  }
  return { id: "youtube", status: anyOk ? 200 : 0, text: lines.join("\n").slice(0, MAX_CHARS) };
}

// ---- sitemap: per-post pages for sites without a feed ----
// lastmod moves whenever a page is edited (Claude Corps: lastmod Oct 9,
// published Jun 11), so it is only a cheap prefilter; the page's own
// datePublished decides. Posts older than POST_WINDOW_DAYS are dropped.
const LASTMOD_DAYS = 14;
const POST_WINDOW_DAYS = 8; // a week, so Sunday sees the whole week
const MAX_POSTS = 10;

async function fetchSitemap(src: SourceDef): Promise<FetchResult> {
  const { status, body } = await get(src.url);
  if (status !== 200) return { id: src.id, status, text: "" };
  const now = Date.now();
  const recent = [...body.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*(?:<lastmod>([^<]+)<\/lastmod>)?/g)]
    .map((m) => ({ loc: m[1].trim(), lastmod: Date.parse(m[2] ?? "") }))
    .filter((u) => u.loc.startsWith(src.prefix ?? "\u0000") && now - u.lastmod < LASTMOD_DAYS * 86_400_000)
    .sort((a, b) => b.lastmod - a.lastmod)
    .slice(0, MAX_POSTS);

  const posts = await Promise.all(
    recent.map(async ({ loc }) => {
      try {
        const page = await get(loc);
        if (page.status !== 200) return null;
        const html = page.body;
        const published = html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1];
        const ts = Date.parse(published ?? "");
        if (!ts || now - ts > POST_WINDOW_DAYS * 86_400_000) return null;
        const title =
          html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ??
          html.match(/<title>([^<]*)<\/title>/)?.[1]?.replace(/\s*\\\s*Anthropic\s*$/, "") ??
          loc;
        const desc = html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] ?? "";
        const text = cleanHtml(html).slice(0, 1500);
        return `## ${decode(title)}\nURL: ${loc}\nPublished: ${new Date(ts).toISOString().slice(0, 10)}\n${decode(desc)}\n\n${text}`;
      } catch {
        return null;
      }
    })
  );
  // nothing recent is a quiet source, not a broken one
  return { id: src.id, status: 200, text: posts.filter(Boolean).join("\n\n---\n\n").slice(0, MAX_CHARS) };
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

// ---- entry point ----

export async function fetchSource(src: SourceDef): Promise<FetchResult> {
  if (src.kind === "youtube") return fetchYoutube();
  if (src.kind === "sitemap") return fetchSitemap(src);
  if (src.kind === "xai") {
    const { xSearch } = await import("./xsearch");
    const r = await xSearch();
    return { id: src.id, status: r.status, text: r.text, error: r.error };
  }
  try {
    // {since}: a unix time 3 days back. Show/Ask HN used Algolia's `search`,
    // which ranks by all-time relevance — every run got 2012's top posts.
    // `search_by_date` plus this window returns this week's instead.
    const url = src.url.replace("{since}", String(Math.floor(Date.now() / 1000) - 3 * 86_400));
    const { status, body } = await get(url);
    if (status !== 200) return { id: src.id, status, text: "" };
    let text: string;
    switch (src.kind) {
      case "rss":
        text = feedToText(body);
        break;
      case "hn":
        text = hnToText(body);
        break;
      case "json-hf":
        text = hfPapersToText(body);
        break;
      case "arxiv":
        text = arxivToText(body);
        break;
      case "bsky":
        text = bskyToText(body);
        break;
      default:
        text = cleanHtml(body);
    }
    return { id: src.id, status, text: text.slice(0, MAX_CHARS) };
  } catch (e) {
    return { id: src.id, status: 0, text: "", error: String(e).slice(0, 200) };
  }
}

export function sourceById(id: string): SourceDef {
  const s = SOURCES.find((s) => s.id === id);
  if (!s) throw new Error(`unknown source id: ${id}`);
  return s;
}
