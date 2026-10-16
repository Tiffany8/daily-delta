import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// Auth (PRD §13.1, decided in step 5): one passphrase in DELTA_PASSPHRASE,
// typed once, exchanged for a signed httpOnly cookie. Not a Supabase magic
// link: on iOS the installed PWA has its own cookie jar, separate from Safari,
// and an emailed link opens in Safari — so a magic link can never sign in the
// home-screen app. A passphrase typed inside the app works in both.
//
// The cookie is an HMAC over a fixed label keyed by the passphrase, so
// changing the passphrase signs every device out. Reading stays public;
// only state writes (thumbs, Done, Keep, Remove, seen) require it.

export const SESSION_COOKIE = "delta_session";
const LABEL = "delta-session-v1";

function secret(): string | null {
  const s = process.env.DELTA_PASSPHRASE;
  return s && s.length >= 8 ? s : null;
}

function token(key: string): string {
  return createHmac("sha256", key).update(LABEL).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The cookie value for a correct passphrase, or null. */
export function sessionFor(passphrase: string): string | null {
  const key = secret();
  if (!key || !same(passphrase, key)) return null;
  return token(key);
}

export async function isSignedIn(): Promise<boolean> {
  const key = secret();
  if (!key) return false;
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return !!value && same(value, token(key));
}
