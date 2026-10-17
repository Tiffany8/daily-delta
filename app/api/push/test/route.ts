import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { notifyEdition } from "@/lib/push";
import { getLatestDaily } from "@/lib/queries";

// "Send a test nudge" from /welcome: the latest daily's top headline, now,
// so the push path can be proven without waiting for 6:30.
export async function POST() {
  if (!(await isSignedIn())) return NextResponse.json({ error: "sign in" }, { status: 401 });
  const row = await getLatestDaily();
  const fresh = (row?.data.items ?? []).filter((i) => (i.carry_count ?? 0) === 0);
  const outcome = await notifyEdition({ kind: "daily", headline: fresh[0]?.headline ?? null, more: Math.max(0, fresh.length - 1), url: row ? `/d/${row.id}#${fresh[0]?.id ?? ""}` : "/" });
  return NextResponse.json({ outcome }, { status: outcome.startsWith("push: sent") ? 200 : 502 });
}
