import { NextResponse } from "next/server";
import { vapidPublicKey } from "@/lib/push";

export const dynamic = "force-dynamic";

// The VAPID public key, read at request time so it isn't baked into a build.
export async function GET() {
  const key = vapidPublicKey();
  return key ? NextResponse.json({ key }) : NextResponse.json({ error: "push not configured" }, { status: 503 });
}
