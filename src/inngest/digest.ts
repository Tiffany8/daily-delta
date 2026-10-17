// The pipeline as an Inngest function (PRD §7):
//   fetch → extract → select+write → validate → carry → persist → notify
//
// Each source is its own step.run so one 403 doesn't fail the run, and every
// model call sits inside a durable step with automatic retry — the direct fix
// for v1's silent hang. Scheduled (build step 4) with the manual event kept
// as a second trigger for re-runs and corrections.
//
// One deviation from the PRD's stage diagram, on purpose: fetch and extract
// run per-source inside a single step. Splitting them would ship ~35 raw page
// texts through Inngest's step-state memoization; combined, a step returns
// only its compact candidate list, and a retry refetches the page it's about
// to re-extract — which is what you want anyway.

import { notifyEdition } from "../lib/push";
import { formatRunLog } from "../lib/runlog";
import { NonRetriableError } from "inngest";
import { inngest } from "./client";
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
import { startRun, persistDigest, closeRun, failOpenRuns, contentCounts } from "../pipeline/persist";
import { sourceHealthNote } from "../pipeline/health";
import { validateDigest } from "../lib/validate";
import { EXTRACT_MODEL, SELECT_MODEL } from "../pipeline/model";
import type { Digest, DigestKind, Item } from "../lib/digest";

/** Today in the reader's timezone — the run defines the edition's date. */
function todayEastern(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

// PRD §7 wants 6:30am / 7:00am Eastern. It offers two ways to dodge the DST
// trap — edit the UTC cron each November, or schedule timezone-aware — and
// this is the second: Inngest's TZ= prefix keeps the Eastern wall-clock time
// across both DST transitions with nothing to remember.
const CRON: Record<DigestKind, string> = {
  daily: "TZ=America/New_York 30 6 * * 1-5",
  weekly: "TZ=America/New_York 0 7 * * 0",
};

function makeDigestFunction(kind: DigestKind) {
  return inngest.createFunction(
    {
      id: `digest-${kind}`,
      retries: 2,
      onFailure: async ({ error }) => {
        await failOpenRuns(kind, String(error));
      },
    },
    [{ event: `digest/${kind}.run` }, { cron: CRON[kind] }],
    async ({ event, step }) => {
      const date = (event.data?.date as string | undefined) ?? todayEastern();
      const digestId = `${date}-${kind}`;

      const runId = await step.run("start-run", () => startRun(kind));

      // fetch + extract, one durable step per source, in parallel
      const results: SourceResult[] = await Promise.all(
        SOURCES.map((src) => step.run(`source:${src.id}`, () => fetchAndExtract(src)))
      );

      const sourcesOk = results.filter((r) => r.status === 200).map((r) => r.id);
      // "skipped" is an optional source without its key — neither ok nor bad
      const sourcesBad = results
        .filter((r) => r.status !== 200 && r.status !== "skipped")
        .map((r) => `${r.id}:${r.status}`);

      // A gateway outage must fail loudly, not publish a manufactured quiet
      // day: if most fetchable sources couldn't be extracted, stop here.
      const fetched = results.filter((r) => r.status === 200 || r.status === "extract-failed");
      const extractFailed = results.filter((r) => r.status === "extract-failed");
      if (fetched.length > 0 && extractFailed.length > fetched.length / 2) {
        throw new Error(
          `extract failed on ${extractFailed.length}/${fetched.length} fetched sources — model access is down, not the news`
        );
      }
      if (sourcesOk.length < 5) {
        throw new Error(`only ${sourcesOk.length} sources fetched — that's an outage, not a quiet day`);
      }

      // carry is computed before select so the model knows what's already
      // following her around; it excludes nothing yet (today's ids unknown).
      const carriedPreview: Item[] =
        kind === "daily" ? await step.run("carry", () => computeCarry([])) : [];

      // select+write: the context build is one step, then each model attempt
      // is its own step — its own invocation, its own 300s window. Run #1
      // failed at exactly this seam: three sonnet attempts inside one step
      // blew the function timeout.
      const ctx = await step.run("select-context", () =>
        buildSelectContext({ kind, date, results, carriedIds: carriedPreview.map((i) => i.id) })
      );

      let selection: { digest: Digest; attempts: number; costUsd: number; warnings: string[] } | null =
        null;
      const messages: ChatMessage[] = [{ role: "user", content: ctx.initialUser }];
      let selectCost = 0;
      let lastErrors: string[] = [];
      for (let attempt = 1; attempt <= 3 && !selection; attempt++) {
        const call = await step.run(`select-attempt-${attempt}`, () => selectAttempt(ctx, messages));
        selectCost += call.costUsd;
        const ev = evaluateReply(ctx, call.text); // deterministic — safe outside a step
        if (ev.digest) {
          selection = { digest: ev.digest, attempts: attempt, costUsd: selectCost, warnings: ev.warnings };
        } else {
          lastErrors = ev.errors;
          messages.push({ role: "assistant", content: call.text });
          messages.push({ role: "user", content: retryMessage(ev.errors) });
        }
      }
      if (!selection) {
        throw new NonRetriableError(
          `select+write failed validation after 3 attempts:\n${lastErrors.join("\n")}`
        );
      }

      // weekly second pass: diagram + quiz + task from the selection, in its
      // own steps — one generation carrying all of it was measured outliving
      // the 800s Fluid ceiling (PRD §7). Same retry contract as the first pass.
      if (kind === "weekly") {
        const exCtx = await step.run("extras-context", () => buildExtrasContext(selection!.digest));
        const exMessages: ChatMessage[] = [{ role: "user", content: exCtx.initialUser }];
        let merged: Digest | null = null;
        for (let attempt = 1; attempt <= 3 && !merged; attempt++) {
          const call = await step.run(`extras-attempt-${attempt}`, () => extrasAttempt(exCtx, exMessages));
          selection.costUsd += call.costUsd;
          const ev = evaluateExtrasReply(selection.digest, call.text, exCtx.reviewIds); // deterministic
          if (ev.digest) {
            merged = ev.digest;
            selection.warnings.push(...ev.warnings);
            selection.attempts += attempt;
          } else {
            lastErrors = ev.errors;
            exMessages.push({ role: "assistant", content: call.text });
            exMessages.push({ role: "user", content: retryMessage(ev.errors) });
          }
        }
        if (!merged) {
          throw new NonRetriableError(
            `weekly extras failed validation after 3 attempts:\n${lastErrors.join("\n")}`
          );
        }
        selection.digest = merged;
      }

      // source health footer (SOURCES.md): a source that just hit three
      // consecutive failed runs is named once, in a line she'll see.
      const healthNote = await step.run("source-health", () => sourceHealthNote(sourcesBad));

      // assemble: new items first, carried below, minus any id the model
      // used anyway. Deterministic code — safe outside a step.
      const newIds = new Set(selection.digest.items.map((i) => i.id));
      const carried = carriedPreview.filter((i) => !newIds.has(i.id));
      const digest: Digest = {
        ...selection.digest,
        id: digestId,
        items: [...selection.digest.items, ...carried],
        footer_note: [selection.digest.footer_note, healthNote].filter(Boolean).join(" ") || null,
      };

      const finalCheck = validateDigest(digest, kind);
      if (finalCheck.errors.length) {
        throw new NonRetriableError(
          `assembled digest failed validation: ${finalCheck.errors.join("; ")}`
        );
      }

      const enriched = await step.run("enrich-thumbnails", () => enrichThumbnails(digest));

      const costUsd =
        results.reduce((n, r) => n + r.costUsd, 0) + selection.costUsd;

      await step.run("persist", () =>
        persistDigest({
          runId,
          digest: enriched as Digest,
          carriedIds: carried.map((i) => i.id),
        })
      );

      const status = selection.digest.items.length === 0 ? "quiet" : "ok";

      // notify (PRD §9.3): one push, body = the top headline. notifyEdition
      // never throws; its outcome goes into runs.notes and the run proceeds.
      const pushNote = await step.run("notify", () =>
        notifyEdition({
          kind,
          headline: digest.items.find((i) => (i.carry_count ?? 0) === 0)?.headline ?? null,
          more: Math.max(0, digest.items.filter((i) => (i.carry_count ?? 0) === 0).length - 1),
          // tapping it opens that edition at that item, not wherever she last was
          url: `/d/${digest.id}#${digest.items.find((i) => (i.carry_count ?? 0) === 0)?.id ?? ""}`,
        })
      );
      await step.run("close-run", () =>
        closeRun({
          runId,
          status,
          costUsd: Number(costUsd.toFixed(4)),
          models: { extract: EXTRACT_MODEL, select: SELECT_MODEL },
          sourcesOk,
          sourcesBad,
          notes: [
            `select attempts: ${selection.attempts}`,
            contentCounts(digest),
            ctx.thumbsNote,
            pushNote,
            selection.warnings.length ? `warnings: ${selection.warnings.join(" | ")}` : "",
            formatRunLog(digest.run_log),
          ]
            .filter(Boolean)
            .join("\n"),
        })
      );

      return { digestId, status, items: digest.items.length, costUsd, sourcesBad };
    }
  );
}

export const dailyDigest = makeDigestFunction("daily");
export const weeklyDigest = makeDigestFunction("weekly");
