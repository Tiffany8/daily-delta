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
          if (!confirm(`Run the ${kind} now? It replaces today's ${kind} edition if there is one, and sends a nudge.`))
            return;
          setBusy(true);
          setMsg(await action(kind));
          setBusy(false);
        }}
      >
        {busy ? "Queuing…" : `Run ${kind} now`}
      </button>
      {msg && <span className="admin-note">{msg}</span>}
    </div>
  );
}
