import { notFound, redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import { getPreview } from "@/lib/drafts";
import { Edition } from "@/components/Edition";

export const dynamic = "force-dynamic";

// A preview run's result (/admin: draft → preview → commit). Rendered exactly
// like an edition, without controls, under a banner that says it isn't one.

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) redirect("/login");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = await getPreview(id);
  if (!p) notFound();
  const keys = Object.keys(p.drafts ?? {});
  const secs = Math.round(((p.finished_at ? new Date(p.finished_at) : new Date()).getTime() - new Date(p.started_at).getTime()) / 1000);

  return (
    <>
      {p.status === "running" && <meta httpEquiv="refresh" content="10" />}
      <div className="frame preview-banner-wrap">
        <a className="back-link" href="/admin?tab=instructions">
          ‹&nbsp; Admin
        </a>
        <div className={`preview-banner ${p.status}`}>
          <p className="preview-title">
            Preview · {p.kind} · {p.status === "running" ? `running ${secs}s…` : p.status}
          </p>
          <p className="admin-note">
            Not published — no edition replaced, no nudge, nothing marked. Instructions used:{" "}
            {keys.length ? `your drafts of ${keys.join(", ")}, live for the rest` : "the live ones (no drafts)"}.
            {p.cost != null && ` Cost $${p.cost.toFixed(2)} · ${secs}s.`}
          </p>
          {p.status === "running" && (
            <p className="admin-note">A real run takes about 2 minutes (weekly ~4). This page refreshes itself.</p>
          )}
          {p.status !== "running" && (
            <p className="admin-note">
              <a href="/">Compare with today&rsquo;s live edition</a> ·{" "}
              {keys.length ? <a href="/admin?tab=instructions">Commit or discard the drafts</a> : <a href="/admin?tab=instructions">Back to the docs</a>}
            </p>
          )}
          {p.error && <pre className="run-error">{p.error}</pre>}
          {p.notes && (
            <details>
              <summary className="admin-note">Run notes and audit log</summary>
              <pre className="run-notes">{p.notes}</pre>
            </details>
          )}
        </div>
      </div>
      {p.digest && <Edition digest={p.digest} number={null} prev={null} next={null} preview />}
    </>
  );
}
