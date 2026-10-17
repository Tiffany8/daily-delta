import webpush from "web-push";
import { pool } from "./db";

// Web push (PRD §9.3). One push per edition, body = the top headline, tap
// opens /. No badge, ever. A failed push is reported in runs.notes by the
// caller and never blocks or fails the run.
//
// Keys: VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (`npx web-push generate-vapid-keys`).
// The subject is the site URL rather than a mailto:, so no address goes to
// the push services.

const SUBJECT = process.env.VAPID_SUBJECT ?? "https://daily-delta-pearl.vercel.app";

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || null;
}

function configured(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(SUBJECT, pub, priv);
  return true;
}

export async function saveSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  await pool.query(
    `insert into push_subscriptions (endpoint, keys) values ($1, $2)
     on conflict (endpoint) do update set keys = excluded.keys`,
    [sub.endpoint, JSON.stringify(sub.keys)]
  );
}

/** Send one edition's nudge to every subscription. Never throws — returns a
 *  one-line outcome for runs.notes. Gone subscriptions (404/410) are pruned. */
export async function notifyEdition(opts: {
  kind: "daily" | "weekly";
  headline: string | null;
  /** how many other new items the edition has — its size, never a backlog */
  more?: number;
  url?: string;
}): Promise<string> {
  try {
    if (!configured()) return "push: skipped (no VAPID keys)";
    const { rows } = await pool.query(`select endpoint, keys from push_subscriptions`);
    if (!rows.length) return "push: skipped (no subscriptions)";
    // The headline is the title: iOS already labels every notification
    // "from Diff", so a "Diff" title only repeated it (her review).
    const more = opts.more ?? 0;
    const payload = JSON.stringify(
      opts.headline
        ? {
            title: opts.headline,
            body:
              opts.kind === "weekly"
                ? "Sunday's read — with a quiz and a task."
                : more > 0
                  ? `And ${more} more — about a minute.`
                  : "One thing today — about a minute.",
            url: opts.url ?? (opts.kind === "weekly" ? "/weekly" : "/"),
          }
        : { title: "Nothing new moved today", body: "A quiet day, on purpose.", url: opts.url ?? "/" }
    );
    let sent = 0;
    const failed: string[] = [];
    for (const r of rows) {
      try {
        await webpush.sendNotification({ endpoint: r.endpoint, keys: r.keys }, payload, { TTL: 6 * 3600 });
        sent++;
        await pool.query(`update push_subscriptions set last_ok_at = now() where endpoint = $1`, [r.endpoint]);
      } catch (e: any) {
        const code = e?.statusCode ?? 0;
        if (code === 404 || code === 410) {
          await pool.query(`delete from push_subscriptions where endpoint = $1`, [r.endpoint]);
          failed.push(`${code} (expired, removed)`);
        } else failed.push(String(code || e?.message || e).slice(0, 80));
      }
    }
    return `push: sent ${sent}/${rows.length}${failed.length ? `, failed: ${failed.join("; ")}` : ""}`;
  } catch (e: any) {
    return `push: error ${String(e?.message ?? e).slice(0, 120)}`;
  }
}
