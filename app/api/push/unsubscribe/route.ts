import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { pool } from "@/lib/db";

// Turn the nudge off for this device: forget its subscription.
export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "sign in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await pool.query(`delete from push_subscriptions where endpoint = $1`, [endpoint]);
  return NextResponse.json({ ok: true });
}
