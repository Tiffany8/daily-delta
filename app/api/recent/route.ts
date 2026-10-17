import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

// The pages the service worker keeps for offline reading (PRD §9.2):
// today, the weekly, and the last ten editions.
export async function GET() {
  const { rows } = await pool.query(`select id from digests order by date desc, id desc limit 10`);
  return NextResponse.json({ paths: ["/", "/weekly", ...rows.map((r: any) => `/d/${r.id}`)] });
}
