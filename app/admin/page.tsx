import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isSignedIn } from "@/lib/auth";
import { getDocs, getReliability, getRuns, repoDoc, saveDoc } from "@/lib/admin";
import { canCommit, commitDraft, discardDraft, getDrafts, recentPreviews, saveDraft, startPreview } from "@/lib/drafts";
import { inngest } from "@/inngest/client";
import { PreviewButtons, RunButton } from "@/components/AdminControls";

export const dynamic = "force-dynamic";

// /admin (BUILD step 8, PRD §9.1): signed-in only. Reliability first — it's
// the product requirement — then runs with their structured run_log, then the
// pipeline_docs the select model reads, editable here with drift from git
// shown, and a manual run behind a confirm.

const ET = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

async function guard() {
  if (!(await isSignedIn())) redirect("/login");
}

async function saveDraftAction(form: FormData) {
  "use server";
  await guard();
  await saveDraft(String(form.get("key")), String(form.get("markdown") ?? ""));
  revalidatePath("/admin");
}

async function discardDraftAction(form: FormData) {
  "use server";
  await guard();
  await discardDraft(String(form.get("key")));
  revalidatePath("/admin");
}

async function commitDraftAction(form: FormData) {
  "use server";
  await guard();
  const key = String(form.get("key"));
  const note = String(form.get("message") ?? "").trim();
  let result: string;
  try {
    const url = await commitDraft(key, note || `Edit ${key} from /admin`);
    result = `committed ${key}${url ? ` — ${url}` : ""}`;
  } catch (e: any) {
    result = `couldn't commit ${key}: ${String(e?.message ?? e)}`;
  }
  revalidatePath("/admin");
  redirect(`/admin?tab=instructions&msg=${encodeURIComponent(result)}`);
}

async function previewAction(form: FormData) {
  "use server";
  await guard();
  const kind = form.get("kind") === "weekly" ? "weekly" : "daily";
  const id = await startPreview(kind);
  try {
    await inngest.send({ name: "digest/preview.run", data: { previewId: id } });
  } catch (e: any) {
    redirect(`/admin?tab=instructions&msg=${encodeURIComponent(`couldn't start the preview: ${String(e?.message ?? e).slice(0, 120)}`)}`);
  }
  redirect(`/admin/previews/${id}`);
}

// a live doc that differs from the repo shouldn't happen any more (edits are
// drafts until committed), but if it does — e.g. edited before drafts existed
// — this puts the repo text back
async function resetLiveAction(form: FormData) {
  "use server";
  await guard();
  const key = String(form.get("key"));
  const repo = repoDoc(key);
  if (repo != null) await saveDoc(key, repo);
  revalidatePath("/admin");
}

async function triggerRunAction(kind: "daily" | "weekly"): Promise<string> {
  "use server";
  if (!(await isSignedIn())) return "sign in first";
  try {
    await inngest.send({ name: `digest/${kind}.run`, data: { trigger: "admin" } });
    return `${kind} run queued — it appears below in a minute or two`;
  } catch (e: any) {
    return `couldn't queue: ${String(e?.message ?? e).slice(0, 120)}`;
  }
}

function dur(secs: number | null) {
  if (secs == null) return "—";
  return secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
}

// Three jobs, three tabs (her review: one long page read as cluttered).
const TABS = [
  { id: "health", label: "Health" },
  { id: "runs", label: "Runs" },
  { id: "instructions", label: "Instructions" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ msg?: string; tab?: string }> }) {
  await guard();
  const { msg, tab: rawTab } = await searchParams;
  const tab: Tab = TABS.find((t) => t.id === rawTab)?.id ?? "health";
  const [reliability, runs, docs, drafts, previews] = await Promise.all([
    getReliability(14),
    getRuns(30),
    getDocs(),
    getDrafts(),
    recentPreviews(5),
  ]);
  const draftKeys = Object.keys(drafts);
  const committable = canCommit();

  return (
    <div className="frame admin wide">
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      <h1 className="page-title">Admin</h1>
      <nav className="admin-tabs" aria-label="Admin sections">
        {TABS.map((t) => (
          <a key={t.id} href={`/admin?tab=${t.id}`} className={tab === t.id ? "on" : ""} aria-current={tab === t.id ? "page" : undefined}>
            {t.label}
            {t.id === "instructions" && draftKeys.length > 0 && <span className="tab-flag"> · draft</span>}
          </a>
        ))}
      </nav>

      {tab === "health" && (
      <section className="admin-section">
        <span className="section-label">Reliability · last 14 days</span>
        <div className="admin-stats">
          {reliability.map((r: any) => (
            <div key={r.kind} className="admin-stat">
              <span className="stat-kind">{r.kind}</span>
              <span className="stat-main">
                {r.ok} ok · {r.failed} failed
              </span>
              <span className="stat-sub">
                avg {dur(r.avg_secs)} · ${r.avg_cost ?? "—"}
              </span>
            </div>
          ))}
        </div>
        <p className="admin-note">
          Morning nudge: <a href="/welcome">turn it on or off for this device</a>.
        </p>
        <div className="admin-actions">
          <RunButton kind="daily" action={triggerRunAction} />
          <RunButton kind="weekly" action={triggerRunAction} />
        </div>
      </section>

      )}

      {tab === "runs" && (
      <section className="admin-section">
        <span className="section-label">Runs</span>
        {runs.map((r: any) => (
          <details key={r.id} className="run-row">
            <summary>
              <span className={`run-status ${r.status}`}>{r.status}</span>
              <span className="run-when">
                {ET.format(new Date(r.started_at))} · {r.kind}
              </span>
              <span className="run-meta">
                {dur(r.secs)} · {r.cost != null ? `$${r.cost.toFixed(2)}` : "—"}
              </span>
            </summary>
            <div className="run-body">
              {r.digest_id && (
                <p>
                  <a href={`/d/${r.digest_id}`}>{r.digest_id}</a>
                  {r.models?.select && ` · ${r.models.select.replace("anthropic/", "")}`}
                </p>
              )}
              {r.sources_bad?.length > 0 && <p className="run-bad">failed sources: {r.sources_bad.join(", ")}</p>}
              {r.error && <pre className="run-error">{r.error}</pre>}
              {r.notes && <pre className="run-notes">{r.notes}</pre>}
            </div>
          </details>
        ))}
      </section>

      )}

      {tab === "instructions" && (
      <section className="admin-section" id="docs">
        <span className="section-label">Pipeline docs</span>
        <p className="admin-note">
          The instructions Diff&rsquo;s AI follows each morning. Editing saves a <strong>draft</strong> — the live
          instructions don&rsquo;t change. <strong>Preview</strong> runs the whole pipeline with your drafts and
          publishes nothing. <strong>Commit</strong> saves a draft to the repo and makes it live, together.
        </p>
        {msg && <p className="admin-msg">{msg}</p>}
        {!committable && (
          <p className="admin-note">Commit needs a GitHub token (GITHUB_TOKEN) — drafts and previews work without it.</p>
        )}
        <form action={previewAction} className="preview-bar">
          <span className="admin-note">
            {draftKeys.length
              ? `Try your drafts (${draftKeys.join(", ")}) without publishing:`
              : "Try the current instructions without publishing (no drafts yet):"}
          </span>
          <PreviewButtons draftKeys={draftKeys} />
        </form>
        {previews.length > 0 && (
          <ul className="preview-list">
            {previews.map((p: any) => (
              <li key={p.id}>
                <a href={`/admin/previews/${p.id}`}>
                  {ET.format(new Date(p.started_at))} · {p.kind} · {p.status}
                  {p.keys?.length ? ` · drafts: ${p.keys.join(", ")}` : ""}
                </a>
              </li>
            ))}
          </ul>
        )}
        {docs.map((d) => {
          const draft = drafts[d.key];
          return (
            <details key={d.key} className="doc-row" open={!!draft}>
              <summary>
                <span className="doc-key">{d.key}</span>
                <span className={`doc-drift${draft ? " drift" : ""}`}>
                  {draft
                    ? "draft — not live"
                    : d.matchesRepo === false
                      ? "live differs from the repo"
                      : d.matchesRepo
                        ? "same as the repo"
                        : "repo copy unavailable"}
                </span>
                <span className="run-meta">{(draft?.markdown ?? d.markdown).length.toLocaleString()} chars</span>
              </summary>
              <form action={saveDraftAction} className="doc-form">
                <input type="hidden" name="key" value={d.key} />
                <textarea name="markdown" defaultValue={draft?.markdown ?? d.markdown} rows={18} spellCheck={false} />
                <div className="doc-buttons">
                  <button type="submit">Save draft</button>
                  {d.matchesRepo === false && !draft && (
                    <button type="submit" formAction={resetLiveAction} className="secondary">
                      Reset live to the repo
                    </button>
                  )}
                </div>
              </form>
              {draft && (
                <div className="draft-actions">
                  <form action={commitDraftAction} className="commit-form">
                    <input type="hidden" name="key" value={d.key} />
                    <input name="message" placeholder={`What changed in ${d.key}? (commit message)`} aria-label="Commit message" />
                    <button type="submit" disabled={!committable}>
                      Commit to repo + make live
                    </button>
                  </form>
                  <form action={discardDraftAction}>
                    <input type="hidden" name="key" value={d.key} />
                    <button type="submit" className="secondary">
                      Discard draft
                    </button>
                  </form>
                </div>
              )}
            </details>
          );
        })}
      </section>
      )}

    </div>
  );
}
