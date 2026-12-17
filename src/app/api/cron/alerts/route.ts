import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runJobAlerts } from "@/server/alerts/run";
import { withJobLog } from "@/server/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(request.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checks job alerts on their own (the daily ingest run also does this). Requires CRON_SECRET. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await withJobLog("job_alerts", () => runJobAlerts())) });
  } catch (error) {
    console.error("[cron/alerts]", error);
    return NextResponse.json({ ok: false, error: "Alert run failed" }, { status: 500 });
  }
}
