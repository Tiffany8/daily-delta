"use client";

import { useEffect, useState } from "react";

// PWA client pieces (PRD §9.2): service-worker registration, the first-run
// redirect, and the "Turn on the morning nudge" button. Two iOS constraints
// shape all of it: push exists only in the installed home-screen app, and
// the permission prompt must come from a tap — never on load.

export function isStandalone(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true // older iOS
  );
}

export function RegisterSW() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // a tapped notification asks the open app to go to its edition (sw.js)
    const onMessage = (e: MessageEvent) => {
      const url = e.data?.type === "open" && typeof e.data.url === "string" ? new URL(e.data.url, location.href) : null;
      if (url && url.origin === location.origin) location.assign(url.href);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  return null;
}

/** First launch from the home screen goes to /welcome once, so the nudge is
 *  offered where it can actually work. Never again after any choice there. */
export function FirstRun() {
  useEffect(() => {
    try {
      if (isStandalone() && !localStorage.getItem("welcomed")) location.replace("/welcome");
    } catch {}
  }, []);
  return null;
}

function urlB64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type NudgeState = "checking" | "browser" | "unsupported" | "off" | "on" | "denied" | "working" | "error";

export function NudgeButton({ signedIn }: { signedIn: boolean }) {
  const [state, setState] = useState<NudgeState>("checking");
  const [detail, setDetail] = useState("");

  useEffect(() => {
    (async () => {
      if (!isStandalone()) return setState("browser");
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setState("working");
    try {
      try {
        localStorage.setItem("welcomed", "1");
      } catch {}
      // the tap is the user gesture iOS requires
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const keyRes = await fetch("/api/push/key");
      if (!keyRes.ok) throw new Error("push isn't set up on the server yet");
      const { key } = await keyRes.json();
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(key) }));
      const save = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!save.ok) throw new Error(save.status === 401 ? "sign in first" : "couldn't save the subscription");
      setState("on");
    } catch (e: any) {
      setDetail(String(e?.message ?? e));
      setState("error");
    }
  }

  if (state === "checking") return null;
  if (state === "browser")
    return <p className="nudge-note">Notifications only work once it&rsquo;s on the home screen.</p>;
  if (state === "unsupported")
    return <p className="nudge-note">This browser can&rsquo;t receive web notifications.</p>;
  if (state === "denied")
    return (
      <p className="nudge-note">
        Notifications are blocked for Diff — allow them in Settings → Notifications → Diff.
      </p>
    );
  if (!signedIn)
    return (
      <p className="nudge-note">
        <a href="/login">Sign in</a> first, then turn on the nudge.
      </p>
    );
  if (state === "on") return <NudgeOn onOff={() => setState("off")} />;
  return (
    <>
      <button type="button" className="nudge-btn" onClick={turnOn} disabled={state === "working"}>
        {state === "working" ? "Turning on…" : "Turn on the morning nudge"}
      </button>
      {state === "error" && <p className="nudge-note">Didn&rsquo;t work: {detail}.</p>}
    </>
  );
}

export function MarkWelcomed() {
  useEffect(() => {
    try {
      localStorage.setItem("welcomed", "1");
    } catch {}
  }, []);
  return null;
}

/** Step one of the first-run screen: done if installed, otherwise how. */
export function HomeScreenStep() {
  const [installed, setInstalled] = useState<boolean | null>(null);
  useEffect(() => setInstalled(isStandalone()), []);
  return (
    <div className="fr-step">
      <div className={`fr-mark${installed ? " done" : ""}`}>
        {installed ? (
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path d="M3 8.4 L6.3 11.6 L13 4.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <span>1</span>
        )}
      </div>
      <div className="fr-text">
        <h2>On your home screen</h2>
        <p>
          {installed === false
            ? "In Safari, tap Share, then Add to Home Screen. Then open Diff from its icon and come back here."
            : "Done. Opens full screen, reads offline, and keeps the last ten editions on the phone."}
        </p>
      </div>
    </div>
  );
}

function NudgeOn({ onOff }: { onOff: () => void }) {
  const [test, setTest] = useState("");
  const [turningOff, setTurningOff] = useState(false);

  // her review: once on, there was no way back
  async function turnOff() {
    setTurningOff(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      onOff();
    } finally {
      setTurningOff(false);
    }
  }

  return (
    <>
      <p className="nudge-on">The morning nudge is on.</p>
      <button
        type="button"
        className="nudge-test"
        disabled={test === "sending"}
        onClick={async () => {
          setTest("sending");
          const res = await fetch("/api/push/test", { method: "POST" }).catch(() => null);
          const body = await res?.json().catch(() => ({}));
          setTest(res?.ok ? "Sent — it should arrive in a few seconds." : `Didn't send: ${body?.outcome ?? body?.error ?? "network error"}`);
        }}
      >
        {test === "sending" ? "Sending…" : "Send a test nudge"}
      </button>
      {test && test !== "sending" && <p className="nudge-note">{test}</p>}
      <button type="button" className="nudge-off" onClick={turnOff} disabled={turningOff}>
        {turningOff ? "Turning off…" : "Turn off the morning nudge"}
      </button>
    </>
  );
}
