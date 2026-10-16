import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { applyOp, parseOp } from "@/lib/state";

// The one write path from the reader into item_state (PRD §9.4). Signed-in
// only; unknown items update nothing and say so.
export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "sign in" }, { status: 401 });
  const op = parseOp(await req.json().catch(() => null));
  if (!op) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const changed = await applyOp(op);
  return NextResponse.json({ changed });
}
