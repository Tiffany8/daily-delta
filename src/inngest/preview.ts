// Preview run (/admin: draft → preview → commit). The same stages as a real
// run — fetch, extract, carry, select+write with retries, weekly extras,
// validate, thumbnails — but the prompt docs are the drafts, and the result
// goes only to the previews table. It publishes nothing: no edition, no push,
// no carry_count bump, no item_state, no runs row (so reliability stats and
// source-health streaks never see a preview).
//
// Deliberately its own function rather than a flag on the scheduled one: the
// 6:30 path stays exactly as it is.

import { NonRetriableError } from "inngest";
import { inngest } from "./client";
import { pool } from "../lib/db";
import { SOURCES } from "../pipeline/sources";
import { fetchAndExtract, type SourceResult } from "../pipeline/extract";
import {
  buildSelectContext,
  selectAttempt,
  evaluateReply,
  retryMessage,
  buildExtrasContext,
  extrasAttempt,
  evaluateExtrasReply,
  type ChatMessage,
} from "../pipeline/select";
import { computeCarry } from "../pipeline/carry";
import { enrichThumbnails } from "../pipeline/enrich";
import { validateDigest } from "../lib/validate";
import { formatRunLog } from "../lib/runlog";
import type { Digest, DigestKind, Item } from "../lib/digest";

async function finish(id: string, fields: { status: "ok" | "failed"; digest?: Digest; cost?: number; notes?: string; error?: string }) {
  await pool.query(
    `update previews set status = $2, digest = $3, cost_usd = $4, notes = $5, error = $6, finished_at = now() where id = $1`,
    [id, fields.status, fields.digest ? JSON.stringify(fields.digest) : null, fields.cost ?? null, fields.notes ?? null, fields.error ?? null]
  );
}

export const previewDigest = inngest.createFunction(
  {
    id: "digest-preview",
    retries: 1,
    onFailure: async ({ event, error }) => {
      const id = (event.data as any)?.event?.data?.previewId;
      if (id) await finish(id, { status: "failed", error: String(error).slice(0, 2000) });
    },
  },
  { event: "digest/preview.run" },
  async ({ event, step }) => {
    const previewId = event.data.previewId as string;
    const row = await step.run("load-preview", async () => {
      const { rows } = await pool.query(`select kind, date::text as date, drafts from previews where id = $1`, [previewId]);
      if (!rows[0]) throw new NonRetriableError(`no preview ${previewId}`);
      return rows[0] as { kind: DigestKind; date: string; drafts: Record<string, string> };
    });
    const { kind, date, drafts } = row;

    const results: SourceResult[] = await Promise.all(
      SOURCES.map((src) => step.run(`source:${src.id}`, () => fetchAndExtract(src)))
    );
    const sourcesBad = results.filter((r) => r.status !== 200 && r.status !== "skipped").map((r) => `${r.id}:${r.status}`);

    // read-only: what would be carried today, without bumping anything
    const carriedPreview: Item[] = kind === "daily" ? await step.run("carry", () => computeCarry([])) : [];

    const ctx = await step.run("select-context", () =>
      buildSelectContext({ kind, date, results, carriedIds: carriedPreview.map((i) => i.id), docsOverride: drafts })
    );
    let digest: Digest | null = null;
    let cost = results.reduce((n, r) => n + r.costUsd, 0);
    let attempts = 0;
    let warnings: string[] = [];
    let lastErrors: string[] = [];
    const messages: ChatMessage[] = [{ role: "user", content: ctx.initialUser }];
    for (let attempt = 1; attempt <= 3 && !digest; attempt++) {
      const call = await step.run(`select-attempt-${attempt}`, () => selectAttempt(ctx, messages));
      cost += call.costUsd;
      attempts = attempt;
      const ev = evaluateReply(ctx, call.text);
      if (ev.digest) {
        digest = ev.digest;
        warnings = ev.warnings;
      } else {
        lastErrors = ev.errors;
        messages.push({ role: "assistant", content: call.text });
        messages.push({ role: "user", content: retryMessage(ev.errors) });
      }
    }
    if (!digest) {
      await step.run("fail", () => finish(previewId, { status: "failed", cost, error: lastErrors.join("\n") }));
      return { previewId, status: "failed" };
    }

    if (kind === "weekly") {
      const selected = digest;
      const exCtx = await step.run("extras-context", () => buildExtrasContext(selected, drafts));
      const exMessages: ChatMessage[] = [{ role: "user", content: exCtx.initialUser }];
      let merged: Digest | null = null;
      for (let attempt = 1; attempt <= 3 && !merged; attempt++) {
        const call = await step.run(`extras-attempt-${attempt}`, () => extrasAttempt(exCtx, exMessages));
        cost += call.costUsd;
        const ev = evaluateExtrasReply(selected, call.text, exCtx.reviewIds);
        if (ev.digest) {
          merged = ev.digest;
          warnings.push(...ev.warnings);
        } else {
          lastErrors = ev.errors;
          exMessages.push({ role: "assistant", content: call.text });
          exMessages.push({ role: "user", content: retryMessage(ev.errors) });
        }
      }
      if (!merged) {
        await step.run("fail-extras", () => finish(previewId, { status: "failed", cost, error: lastErrors.join("\n") }));
        return { previewId, status: "failed" };
      }
      digest = merged;
    }

    const newIds = new Set(digest.items.map((i) => i.id));
    const assembled: Digest = {
      ...digest,
      items: [...digest.items, ...carriedPreview.filter((i) => !newIds.has(i.id))],
    };
    const check = validateDigest(assembled, kind);
    const enriched = (await step.run("enrich-thumbnails", () => enrichThumbnails(assembled))) as Digest;

    const notes = [
      `drafts used: ${Object.keys(drafts).join(", ") || "none"}`,
      `select attempts: ${attempts}`,
      sourcesBad.length ? `failed sources: ${sourcesBad.join(", ")}` : "",
      [...warnings, ...check.warnings].length ? `warnings: ${[...warnings, ...check.warnings].join(" | ")}` : "",
      check.errors.length ? `validation errors (would block a real run): ${check.errors.join("; ")}` : "",
      formatRunLog(enriched.run_log),
    ]
      .filter(Boolean)
      .join("\n");
    await step.run("save-preview", () =>
      finish(previewId, { status: check.errors.length ? "failed" : "ok", digest: enriched, cost: Number(cost.toFixed(4)), notes })
    );
    return { previewId, status: "ok" };
  }
);
