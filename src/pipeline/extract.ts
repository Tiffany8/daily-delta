// extract — one cheap-model call per source (PRD §7). Facts and URLs only,
// no judgment, no ranking; the judgment all lives in the select stage.
// Structured sources (HN, arXiv, HF papers, YouTube listings, Bluesky) skip
// the model entirely — their fetcher already emits candidate lines.

import { callModel, parseJson, EXTRACT_MODEL, type ModelCall } from "./model";
import type { SourceDef } from "./sources";
import { fetchSource, type FetchResult } from "./fetchSource";

export interface Candidate {
  title: string;
  url: string;
  date: string; // ISO date or ""
  facts: string; // 1–3 sentences of substance, no opinion
  kind: "post" | "release" | "video" | "paper" | "discussion";
}

export interface SourceResult {
  id: string;
  status: number | string; // HTTP status, 'skipped', 'extract-failed', or 'err:…'
  candidates: Candidate[];
  /** raw candidate text for structured sources — goes into the select bundle verbatim */
  rawText?: string;
  costUsd: number;
  error?: string;
}

const EXTRACT_SYSTEM = `You turn one fetched web source into candidate items for a daily AI-engineering digest. Extraction only — no ranking, no judgment about importance.

Return a JSON array (no prose, no code fences) of at most 10 objects:
  {"title": "...", "url": "https://...", "date": "YYYY-MM-DD or empty string", "facts": "1-3 sentences of what actually happened or was claimed, concrete and specific", "kind": "post|release|video|paper|discussion"}

Rules:
- Only include entries published within the last 7 days when a date is visible. Undated entries may be included if they appear new.
- Every "url" must be copied verbatim from the source text. Never construct, guess, or complete a URL.
- "facts" carries the substance: what shipped, what was measured, what is argued. No adjectives like "exciting".
- Skip navigation, about pages, job posts, pure marketing, and anything clearly older than a week.
- If the source has nothing usable, return [].`;

export async function fetchAndExtract(src: SourceDef): Promise<SourceResult> {
  const fetched: FetchResult = await fetchSource(src);
  if (fetched.status === "skipped") {
    return { id: src.id, status: "skipped", candidates: [], costUsd: 0 };
  }
  if (fetched.status !== 200) {
    return {
      id: src.id,
      status: fetched.status || (fetched.error ? `err:${fetched.error.slice(0, 60)}` : 0),
      candidates: [],
      costUsd: 0,
      error: fetched.error,
    };
  }
  if (!fetched.text.trim()) {
    // fetched fine but nothing within the window — a quiet source, not a broken one
    return { id: src.id, status: 200, candidates: [], costUsd: 0 };
  }
  if (src.structured) {
    return { id: src.id, status: 200, candidates: [], rawText: fetched.text, costUsd: 0 };
  }

  // Two inline attempts, then report extract-failed rather than sinking the
  // run — the >50% failure guard in the pipeline catches a gateway outage.
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const call: ModelCall = await callModel({
        model: EXTRACT_MODEL,
        system: EXTRACT_SYSTEM,
        messages: [{ role: "user", content: `SOURCE: ${src.name} (${src.url})\n\n${fetched.text}` }],
        // 8000, not 3000: Haiku 5.5 thinks by default and thinking counts
        // against this cap — measured 1.3k–2.8k tokens on one Willison feed,
        // and the runs that crossed 3000 cut the JSON off mid-array.
        maxOutputTokens: 8000,
      });
      const parsed = parseJson<Candidate[]>(call.text);
      const candidates = (Array.isArray(parsed) ? parsed : [])
        .filter((c) => c && typeof c.url === "string" && typeof c.title === "string")
        .slice(0, 10);
      return { id: src.id, status: 200, candidates, costUsd: call.costUsd };
    } catch (e) {
      lastErr = String(e).slice(0, 200);
    }
  }
  return { id: src.id, status: "extract-failed", candidates: [], costUsd: 0, error: lastErr };
}
