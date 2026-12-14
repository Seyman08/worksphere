import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { withJobLog } from "@/server/jobs";
import { runIngestion } from "@/server/ingestion/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by Vercel Cron (see vercel.json). Requires CRON_SECRET. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    const results = await withJobLog("ingest", () => runIngestion());
    return NextResponse.json({ ok: !results.some((r) => r.status === "failed"), results });
  } catch (error) {
    console.error("[cron/ingest]", error);
    return NextResponse.json({ ok: false, error: "Ingestion failed" }, { status: 500 });
  }
}
