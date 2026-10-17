// The machine-readable source registry. prompts/SOURCES.md is the human record
// (and what the select model reads); this file is what the fetch stage runs.
// Keep the two in step: a source removed there gets removed here.

export type FetchKind =
  | "rss" // RSS/Atom — parsed into entry lines in code
  | "html" // page scrape — cleaned text, links kept visible
  | "hn" // Algolia JSON
  | "json-hf" // HF daily papers JSON API
  | "arxiv" // arXiv Atom API
  | "youtube" // channel /videos listing scrape
  | "bsky" // public Bluesky search JSON
  | "xai" // direct api.x.ai x_search — optional, skipped without XAI_API_KEY
  | "sitemap"; // sitemap.xml → recent pages under `prefix`, each fetched for title/date/text

export type SourceClass =
  | "lab"
  | "practitioner"
  | "tooling"
  | "video"
  | "aggregator"
  | "newsletter"
  | "landscape";

export interface SourceDef {
  id: string;
  name: string;
  url: string;
  kind: FetchKind;
  tier: 1 | 1.5 | 2;
  class: SourceClass;
  /** skip the extract model — the fetcher already produces structured candidate lines */
  structured?: boolean;
  /** sitemap only: the URL prefix whose pages count as posts */
  prefix?: string;
}

export const SOURCES: SourceDef[] = [
  // ---- Tier 1 — practitioners (RSS) ----
  { id: "simonwillison", name: "Simon Willison", url: "https://simonwillison.net/tags/ai.atom", kind: "rss", tier: 1, class: "practitioner" },
  { id: "hamel", name: "Hamel Husain", url: "https://hamel.dev/index.xml", kind: "rss", tier: 1, class: "practitioner" },
  { id: "eugeneyan", name: "Eugene Yan", url: "https://eugeneyan.com/rss/", kind: "rss", tier: 1, class: "practitioner" },
  { id: "swyx", name: "swyx", url: "https://www.swyx.io/rss.xml", kind: "rss", tier: 1, class: "practitioner" },
  { id: "chiphuyen", name: "Chip Huyen", url: "https://huyenchip.com/feed.xml", kind: "rss", tier: 1, class: "practitioner" },
  { id: "minimaxir", name: "Max Woolf", url: "https://minimaxir.com/index.xml", kind: "rss", tier: 1, class: "practitioner" },
  { id: "dbreunig", name: "Drew Breunig", url: "https://www.dbreunig.com/feed.xml", kind: "rss", tier: 1, class: "practitioner" },
  { id: "interconnects", name: "Nathan Lambert (Interconnects)", url: "https://www.interconnects.ai/feed", kind: "rss", tier: 1, class: "practitioner" },
  { id: "oneusefulthing", name: "Ethan Mollick (One Useful Thing)", url: "https://www.oneusefulthing.org/feed", kind: "rss", tier: 1, class: "practitioner" },
  { id: "raschka", name: "Sebastian Raschka (Ahead of AI)", url: "https://magazine.sebastianraschka.com/feed", kind: "rss", tier: 1, class: "practitioner" },
  // The Zvi is a convergence detector, never a primary link (SOURCES.md).
  { id: "thezvi", name: "The Zvi", url: "https://thezvi.substack.com/feed", kind: "rss", tier: 1, class: "practitioner" },

  // ---- Tier 1 — labs and vendors ----
  // No RSS exists for either. The /news and /engineering index pages gave
  // titles only, under one URL, undated — so posts could never be cited
  // individually (a run_log standing issue, 2026-10-16). The sitemap lists
  // every post's own URL; each recent one is fetched for its real date.
  { id: "anthropic-news", name: "Anthropic news", url: "https://www.anthropic.com/sitemap.xml", kind: "sitemap", prefix: "https://www.anthropic.com/news/", tier: 1, class: "lab" },
  { id: "anthropic-engineering", name: "Anthropic engineering", url: "https://www.anthropic.com/sitemap.xml", kind: "sitemap", prefix: "https://www.anthropic.com/engineering/", tier: 1, class: "lab" },
  { id: "claude-platform-notes", name: "Claude Platform release notes", url: "https://platform.claude.com/docs/en/release-notes/overview", kind: "html", tier: 1, class: "lab" },
  { id: "claude-code-changelog", name: "Claude Code changelog", url: "https://code.claude.com/docs/en/changelog", kind: "html", tier: 1, class: "lab" },
  { id: "openai-blog", name: "OpenAI blog", url: "https://openai.com/blog/rss.xml", kind: "rss", tier: 1, class: "lab" },
  { id: "google-ai", name: "Google AI blog", url: "https://blog.google/technology/ai/rss/", kind: "rss", tier: 1, class: "lab" },
  { id: "deepmind", name: "Google DeepMind", url: "https://deepmind.google/blog/rss.xml", kind: "rss", tier: 1, class: "lab" },
  { id: "hf-blog", name: "Hugging Face blog", url: "https://huggingface.co/blog/feed.xml", kind: "rss", tier: 1, class: "lab" },
  { id: "mistral", name: "Mistral news", url: "https://mistral.ai/news", kind: "html", tier: 1, class: "lab" },
  { id: "meta-ai", name: "Meta AI blog", url: "https://ai.meta.com/blog/", kind: "html", tier: 1, class: "lab" },

  // ---- Tier 1 — tooling changelogs ----
  { id: "vercel", name: "Vercel changelog", url: "https://vercel.com/atom", kind: "rss", tier: 1, class: "tooling" },
  { id: "cursor", name: "Cursor changelog", url: "https://www.cursor.com/changelog/rss.xml", kind: "rss", tier: 1, class: "tooling" },
  { id: "flyio", name: "Fly.io blog", url: "https://fly.io/blog/feed.xml", kind: "rss", tier: 1, class: "tooling" },
  { id: "sourcegraph", name: "Sourcegraph blog", url: "https://sourcegraph.com/blog/rss.xml", kind: "rss", tier: 1, class: "tooling" },
  // GitHub release feeds — verified 200 from a dev machine 2026-09-19; re-verify from Vercel on first run.
  { id: "gh-vercel-ai", name: "vercel/ai releases", url: "https://github.com/vercel/ai/releases.atom", kind: "rss", tier: 1, class: "tooling" },
  { id: "gh-claude-code", name: "anthropics/claude-code releases", url: "https://github.com/anthropics/claude-code/releases.atom", kind: "rss", tier: 1, class: "tooling" },
  { id: "gh-mcp", name: "modelcontextprotocol releases", url: "https://github.com/modelcontextprotocol/modelcontextprotocol/releases.atom", kind: "rss", tier: 1, class: "tooling" },
  { id: "gh-openai-python", name: "openai/openai-python releases", url: "https://github.com/openai/openai-python/releases.atom", kind: "rss", tier: 1, class: "tooling" },
  { id: "gh-anthropic-sdk", name: "anthropic-sdk-python releases", url: "https://github.com/anthropics/anthropic-sdk-python/releases.atom", kind: "rss", tier: 1, class: "tooling" },
  { id: "gh-langgraph", name: "langgraph releases", url: "https://github.com/langchain-ai/langgraph/releases.atom", kind: "rss", tier: 1, class: "tooling" },

  // ---- Tier 1.5 — curated YouTube (one listing fetch covers every channel) ----
  { id: "youtube", name: "YouTube channels", url: "youtube:channels", kind: "youtube", tier: 1.5, class: "video", structured: true },

  // ---- Tier 2 — aggregators and discussion ----
  { id: "hn-front", name: "HN front page", url: "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30", kind: "hn", tier: 2, class: "aggregator", structured: true },
  { id: "hn-show", name: "Show HN", url: "https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&numericFilters=points%3E40,created_at_i%3E{since}&hitsPerPage=50", kind: "hn", tier: 2, class: "aggregator", structured: true },
  { id: "hn-ask", name: "Ask HN", url: "https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&numericFilters=points%3E20,created_at_i%3E{since}&hitsPerPage=50", kind: "hn", tier: 2, class: "aggregator", structured: true },
  { id: "lobsters", name: "Lobsters (AI tag)", url: "https://lobste.rs/t/ai.rss", kind: "rss", tier: 2, class: "aggregator" },
  { id: "localllama", name: "r/LocalLLaMA weekly top", url: "https://www.reddit.com/r/LocalLLaMA/top/.rss?t=week", kind: "rss", tier: 2, class: "aggregator" },
  { id: "lesswrong", name: "LessWrong curated", url: "https://www.lesswrong.com/feed.xml?view=curated-rss", kind: "rss", tier: 2, class: "aggregator" },
  { id: "arxiv-cscl", name: "arXiv cs.CL", url: "http://export.arxiv.org/api/query?search_query=cat:cs.CL&sortBy=submittedDate&sortOrder=descending&max_results=25", kind: "arxiv", tier: 2, class: "aggregator", structured: true },
  { id: "hf-papers", name: "HF daily papers", url: "https://huggingface.co/api/daily_papers?limit=20", kind: "json-hf", tier: 2, class: "aggregator", structured: true },

  // ---- Tier 2 — newsletters (what they cover, not what they conclude) ----
  { id: "latent-space", name: "Latent Space", url: "https://www.latent.space/feed", kind: "rss", tier: 2, class: "newsletter" },
  { id: "import-ai", name: "Import AI", url: "https://importai.substack.com/feed", kind: "rss", tier: 2, class: "newsletter" },
  { id: "semianalysis", name: "SemiAnalysis", url: "https://semianalysis.com/feed/", kind: "rss", tier: 2, class: "newsletter" },
  { id: "tldr-ai", name: "TLDR AI", url: "https://tldr.tech/api/rss/ai", kind: "rss", tier: 2, class: "newsletter" },
  { id: "pragmatic-engineer", name: "Pragmatic Engineer", url: "https://blog.pragmaticengineer.com/rss/", kind: "rss", tier: 2, class: "newsletter" },
  // moved from buttondown.com/ainews — verified 2026-09-19
  { id: "smol-ai", name: "smol AI News", url: "https://news.smol.ai/rss.xml", kind: "rss", tier: 2, class: "newsletter" },

  // ---- Tier 2 — landscape ----
  { id: "gh-trending", name: "GitHub trending (weekly)", url: "https://github.com/trending?since=weekly", kind: "html", tier: 2, class: "landscape" },
  { id: "bsky", name: "Bluesky search", url: "https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=%22claude%20code%22%20OR%20%22ai%20agents%22&sort=top&limit=25", kind: "bsky", tier: 2, class: "landscape", structured: true },
  // Optional (PRD §7.2): enabled by XAI_API_KEY, skipped cleanly without it.
  { id: "x-search", name: "X (via x_search)", url: "xai:responses", kind: "xai", tier: 2, class: "landscape", structured: true },
];

// YouTube channels the digest watches (SOURCES.md Tier 1.5).
export const YOUTUBE_CHANNELS = [
  "@neondatabase",
  "@aiDotEngineer",
  "@AndrejKarpathy",
  "@LatentSpacePod",
  "@anthropic-ai",
  "@mattpocockuk",
];
