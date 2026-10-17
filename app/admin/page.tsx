import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isSignedIn } from "@/lib/auth";
import { getDocs, getReliability, getRuns, repoDoc, saveDoc } from "@/lib/admin";
import { inngest } from "@/inngest/client";
import { RunButton } from "@/components/AdminControls";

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

async function saveDocAction(form: FormData) {
  "use server";
  await guard();
  await saveDoc(String(form.get("key")), String(form.get("markdown") ?? ""));
  revalidatePath("/admin");
}

async function revertDocAction(form: FormData) {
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

export default async function AdminPage() {
  await guard();
  const [reliability, runs, docs] = await Promise.all([getReliability(14), getRuns(30), getDocs()]);

  return (
    <div className="frame admin">
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      <h1 className="page-title">Admin</h1>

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
        <div className="admin-actions">
          <RunButton kind="daily" action={triggerRunAction} />
          <RunButton kind="weekly" action={triggerRunAction} />
        </div>
      </section>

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

      <section className="admin-section">
        <span className="section-label">Pipeline docs</span>
        <p className="admin-note">
          The instructions Diff&rsquo;s AI follows each morning. Edits here take effect at the next run. The
          official copies live in the code repo; when those are next copied in, an edit made only here is
          replaced — so a doc marked &ldquo;edited&rdquo; still needs saving back to the repo to keep it.
        </p>
        {docs.map((d) => (
          <details key={d.key} className="doc-row">
            <summary>
              <span className="doc-key">{d.key}</span>
              <span className={`doc-drift${d.matchesRepo === false ? " drift" : ""}`}>
                {d.matchesRepo == null ? "repo copy unavailable" : d.matchesRepo ? "same as the repo" : "edited here — not in the repo yet"}
              </span>
              <span className="run-meta">{d.markdown.length.toLocaleString()} chars</span>
            </summary>
            <form action={saveDocAction} className="doc-form">
              <input type="hidden" name="key" value={d.key} />
              <textarea name="markdown" defaultValue={d.markdown} rows={18} spellCheck={false} />
              <div className="doc-buttons">
                <button type="submit">Save</button>
                {d.matchesRepo === false && (
                  <button type="submit" formAction={revertDocAction} className="secondary">
                    Undo edits (use the repo version)
                  </button>
                )}
              </div>
            </form>
          </details>
        ))}
      </section>
    </div>
  );
}
