// Model calls go through the Vercel AI Gateway (PRD §3): provider/model
// strings, one bill. Auth is AI_GATEWAY_API_KEY if set, otherwise the
// deployment's OIDC token — the AI SDK resolves both on its own.
// Model per stage is an environment variable, not a constant (PRD §7.1).

import { streamText } from "ai";

// Chosen 2026-10-16 from side-by-side dry runs on the same day's sources:
// Sonnet 5 took ~5min of silent thinking per select; Opus 5.5 at high effort
// finished the whole run in ~2min at about the same cost, with tighter
// sourcing. Haiku 5.5 is a tenth of Haiku 4.5's price (see the extract cap).
export const EXTRACT_MODEL = process.env.EXTRACT_MODEL ?? "anthropic/claude-haiku-5.5";
export const SELECT_MODEL = process.env.SELECT_MODEL ?? "anthropic/claude-opus-5.5";
/** Optional thinking depth for the select stage (low | medium | high | xhigh | max).
 *  Default "high": Opus 5.5's own default is medium, and she wants it deep. */
export const SELECT_EFFORT = process.env.SELECT_EFFORT || "high";

export interface ModelCall {
  text: string;
  costUsd: number; // 0 when the gateway didn't report one
  inputTokens: number;
  outputTokens: number;
}

export async function callModel(opts: {
  model: string;
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxOutputTokens: number;
  /** Total deadline — a ceiling on a slow-but-alive generation, kept under
   *  the 800s invocation limit so the step fails as a retriable error rather
   *  than being killed by Vercel (the 2026-09-27 weekly died that way). */
  timeoutMs?: number;
  /** Silence deadline: abort if no stream part arrives for this long. This,
   *  not the total deadline, is what detects a hung connection. */
  idleMs?: number;
  /** Ask for summarized thinking so it streams while the model reasons.
   *  Sonnet 5 thinks adaptively by default with display "omitted": the whole
   *  think phase (measured 304s on a 2026-10-16 select) arrives as one empty
   *  block at the end, indistinguishable from a dead socket. "summarized"
   *  changes visibility only — same thinking, same bill. Only for models that
   *  think adaptively; the select stage's. */
  streamThinking?: boolean;
}): Promise<ModelCall> {
  // Streamed, not generateText, with thinking made visible (streamThinking).
  // The 600s total deadline (c926325) couldn't tell a dead socket from a model
  // still thinking: on 2026-10-16 the select call thought silently for 304s
  // before its first byte, and on 10/8, 10/14 and both October weeklies all
  // three retries ran past 600s that way. With summarized thinking streaming,
  // the longest gap measured on a real select was 6.1s across a 283s think —
  // so 120s of silence means hung, and the total deadline only caps slowness.
  const timeoutMs = opts.timeoutMs ?? 300_000;
  const idleMs = opts.idleMs ?? 120_000;
  const started = Date.now();
  const ctl = new AbortController();
  let why: "idle" | "deadline" | null = null;
  const abort = (reason: "idle" | "deadline") => {
    why = reason;
    ctl.abort();
  };
  const deadline = setTimeout(() => abort("deadline"), timeoutMs);
  let idle = setTimeout(() => abort("idle"), idleMs);

  let text = "";
  let finishReason = "unknown";
  let usage: { inputTokens?: number; outputTokens?: number } | undefined;
  let providerMetadata: unknown;
  const progress = () =>
    `${text.length} chars received in ${Math.round((Date.now() - started) / 1000)}s`;
  try {
    const res = streamText({
      model: opts.model,
      system: opts.system,
      messages: opts.messages,
      maxOutputTokens: opts.maxOutputTokens,
      providerOptions: opts.streamThinking
        ? {
            anthropic: {
              thinking: { type: "adaptive", display: "summarized" },
              ...(SELECT_EFFORT ? { effort: SELECT_EFFORT } : {}),
            },
          }
        : undefined,
      abortSignal: ctl.signal,
      onError: () => {}, // surfaced below via the error part, not logged twice
    });
    for await (const part of res.fullStream) {
      clearTimeout(idle);
      idle = setTimeout(() => abort("idle"), idleMs);
      if (part.type === "text-delta") text += part.text;
      else if (part.type === "error") throw part.error;
      else if (part.type === "abort") break;
      else if (part.type === "finish-step") providerMetadata = part.providerMetadata;
      else if (part.type === "finish") {
        finishReason = part.finishReason;
        usage = part.totalUsage;
      }
    }
  } catch (e: any) {
    if (!why) throw e;
  } finally {
    clearTimeout(deadline);
    clearTimeout(idle);
  }
  if (why === "idle")
    throw new Error(
      `model stream stalled — nothing for ${Math.round(idleMs / 1000)}s (${progress()}); upstream likely hung, retry gets a fresh connection`
    );
  if (why === "deadline")
    throw new Error(
      `model call still generating at the ${Math.round(timeoutMs / 1000)}s deadline (${progress()}) — slow, not hung`
    );
  if (!text.trim()) {
    // An empty reply poisons the retry conversation (the API rejects empty
    // content blocks) — fail the call instead, with the reason visible.
    throw new Error(
      `model returned no text (finishReason: ${finishReason}, output tokens: ${usage?.outputTokens ?? "?"}/${opts.maxOutputTokens})`
    );
  }
  // The gateway reports the routed request's dollar cost in provider metadata.
  const gw = (providerMetadata as any)?.gateway;
  const cost = Number(gw?.cost ?? 0) || 0;
  return {
    text,
    costUsd: cost,
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
  };
}

/** Pull one JSON value out of a model reply that may carry prose or fences. */
export function parseJson<T = any>(text: string): T {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  const start = s.search(/[[{]/);
  if (start === -1) throw new Error("no JSON in model reply");
  const end = s.lastIndexOf(s[start] === "[" ? "]" : "}");
  if (end === -1) throw new Error("unterminated JSON in model reply");
  return JSON.parse(s.slice(start, end + 1));
}
