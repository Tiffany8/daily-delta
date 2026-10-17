// Diff's service worker (PRD §9.2, §9.3). Three jobs:
//   1. offline: keep the last ~10 editions on the phone, so it reads on the subway
//   2. push: show the morning nudge — the top headline, once
//   3. notificationclick: open today's edition
// No badge, ever: nothing here calls setAppBadge, and notifications carry no
// count. An unread count is the stated failure mode of the whole project.

const PAGES = "delta-pages-v1";
// v2: v1 also cached icons, which keep their names across versions — her
// phone kept serving the first, faint icon to Add to Home Screen. Bumping
// the name makes activate delete that cache.
const STATIC = "delta-static-v2";
const KEEP = 12; // ~10 editions plus /, /weekly

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGES, STATIC]);
      for (const k of await caches.keys()) if (!keep.has(k)) await caches.delete(k);
      await self.clients.claim();
      await warm();
    })()
  );
});

// Fetch the recent editions into the cache so they're there before she's
// opened them. Best effort — a failure just means fewer pages offline.
async function warm() {
  try {
    const res = await fetch("/api/recent", { cache: "no-store" });
    if (!res.ok) return;
    const { paths } = await res.json();
    const cache = await caches.open(PAGES);
    await Promise.all(
      paths.map(async (p) => {
        try {
          const r = await fetch(p, { credentials: "include" });
          if (r.ok) await cache.put(p, r);
        } catch {}
      })
    );
    await trim(cache);
  } catch {}
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) await cache.delete(k);
}

self.addEventListener("message", (event) => {
  if (event.data === "warm") event.waitUntil(warm());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  // Only content-hashed build output is safe to cache forever (fonts included —
  // next/font emits them under /_next/static/media). Never public/ files like
  // icons: their names don't change when they do.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // pages: network first (today's edition must be today's), cache as fallback
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGES);
        try {
          const res = await fetch(req);
          if (res.ok) {
            await cache.put(url.pathname, res.clone());
            trim(cache);
          }
          return res;
        } catch {
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match("/")) ||
            new Response("Offline, and this page isn't saved on the phone yet.", {
              status: 503,
              headers: { "content-type": "text/plain; charset=utf-8" },
            })
          );
        }
      })()
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "Today's edition is here", {
      body: data.body || "",
      icon: "/icon-192.png",
      tag: "delta-edition", // a new edition replaces an unread old one — they never stack
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const w = wins[0];
      if (!w) return self.clients.openWindow(target);
      // Bring the app forward, then send it to the edition. WindowClient.navigate
      // is refused on iOS — it left her wherever she'd been — so the page is
      // also told to go there itself (RegisterSW listens for this message).
      await w.focus().catch(() => {});
      try {
        if (await w.navigate(target)) return;
      } catch {}
      w.postMessage({ type: "open", url: target });
    })()
  );
});
