"use client";

import { useState } from "react";

// A manual run replaces that day's edition and sends a nudge — so it asks first.
export function RunButton({
  kind,
  action,
}: {
  kind: "daily" | "weekly";
  action: (kind: "daily" | "weekly") => Promise<string>;
}) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="run-btn">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (!confirm(`Publish a real ${kind} run now? It replaces today's ${kind} edition if there is one, and sends a nudge. To try changes without publishing, use Preview under Pipeline docs.`))
            return;
          setBusy(true);
          setMsg(await action(kind));
          setBusy(false);
        }}
      >
        {busy ? "Queuing…" : `Publish a real ${kind} now`}
      </button>
      {msg && <span className="admin-note">{msg}</span>}
    </div>
  );
}

// A preview publishes nothing, but it costs a model run and a few minutes —
// so it asks too (her review: it fired on a stray tap). Wraps the server
// action form's submit buttons with a confirm.
export function PreviewButtons({ draftKeys }: { draftKeys: string[] }) {
  return (
    <>
      {(["daily", "weekly"] as const).map((kind) => (
        <button
          key={kind}
          type="submit"
          name="kind"
          value={kind}
          onClick={(e) => {
            const using = draftKeys.length ? `your drafts of ${draftKeys.join(", ")}` : "the live instructions (no drafts)";
            const ok = confirm(
              `Preview a ${kind} with ${using}?\n\nIt runs the whole pipeline but publishes nothing — no edition replaced, no nudge. Takes about ${kind === "weekly" ? "4" : "2"} minutes and costs about $${kind === "weekly" ? "0.75" : "0.50"}.`
            );
            if (!ok) e.preventDefault();
          }}
        >
          Preview {kind}
        </button>
      ))}
    </>
  );
}
