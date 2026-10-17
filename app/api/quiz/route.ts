import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { gradeShort } from "@/lib/grade";

// Grade one short answer (PRD §9.4). Signed-in only — it costs a model call.
export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "sign in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const digestId = typeof body?.digestId === "string" ? body.digestId : "";
  const index = Number.isInteger(body?.index) ? body.index : -1;
  const answer = typeof body?.answer === "string" ? body.answer : "";
  if (!/^\d{4}-\d{2}-\d{2}-weekly$/.test(digestId) || index < 0 || index > 9) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  try {
    const result = await gradeShort({ digestId, index, answer });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: "grading failed — try again" }, { status: 502 });
  }
}
