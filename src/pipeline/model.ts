// Model calls go through the Vercel AI Gateway (PRD §3): provider/model
// strings, one bill. Auth is AI_GATEWAY_API_KEY if set, otherwise the
// deployment's OIDC token — the AI SDK resolves both on its own.
// Model per stage is an environment variable, not a constant (PRD §7.1).

import { generateText } from "ai";

export const EXTRACT_MODEL = process.env.EXTRACT_MODEL ?? "anthropic/claude-haiku-4.5";
export const SELECT_MODEL = process.env.SELECT_MODEL ?? "anthropic/claude-sonnet-5";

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
  /** Client-side deadline. Without one, a hung upstream connection sits until
   *  Vercel kills the invocation at 800s and Inngest's retry re-hangs the same
   *  way — the 2026-09-27 weekly died exactly like that (a first-pass call
   *  that normally takes ~2min consumed 800s twice). Aborting turns a hang
   *  into a fast, retriable step error on a fresh connection. */
  timeoutMs?: number;
}): Promise<ModelCall> {
  const timeoutMs = opts.timeoutMs ?? 300_000;
  let res: Awaited<ReturnType<typeof generateText>>;
  try {
    res = await generateText({
      model: opts.model,
      system: opts.system,
      messages: opts.messages,
      maxOutputTokens: opts.maxOutputTokens,
      abortSignal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    if (e?.name === "AbortError" || e?.name === "TimeoutError")
      throw new Error(
        `model call exceeded the ${Math.round(timeoutMs / 1000)}s client deadline (upstream likely hung — retry gets a fresh connection)`
      );
    throw e;
  }
  if (!res.text.trim()) {
    // An empty reply poisons the retry conversation (the API rejects empty
    // content blocks) — fail the call instead, with the reason visible.
    throw new Error(
      `model returned no text (finishReason: ${res.finishReason}, output tokens: ${res.usage?.outputTokens ?? "?"}/${opts.maxOutputTokens})`
    );
  }
  // The gateway reports the routed request's dollar cost in provider metadata.
  const gw = (res.providerMetadata as any)?.gateway;
  const cost = Number(gw?.cost ?? 0) || 0;
  return {
    text: res.text,
    costUsd: cost,
    inputTokens: res.usage?.inputTokens ?? 0,
    outputTokens: res.usage?.outputTokens ?? 0,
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
