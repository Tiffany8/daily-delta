import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { saveSubscription } from "@/lib/push";

// Store this device's push subscription. Signed-in only.
export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "sign in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const endpoint = body?.endpoint;
  const p256dh = body?.keys?.p256dh;
  const auth = body?.keys?.auth;
  if (
    typeof endpoint !== "string" || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 ||
    typeof p256dh !== "string" || typeof auth !== "string"
  ) {
    return NextResponse.json({ error: "bad subscription" }, { status: 400 });
  }
  await saveSubscription({ endpoint, keys: { p256dh, auth } });
  return NextResponse.json({ ok: true });
}
