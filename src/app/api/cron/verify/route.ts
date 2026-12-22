import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { withJobLog } from "@/server/jobs";
import { runLivenessChecks } from "@/server/liveness/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily: opens each job's own page and takes closed ones off Worksphere. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    const result = await withJobLog("verify_listings", () => runLivenessChecks(createAdminClient()));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/verify]", error);
    return NextResponse.json({ ok: false, error: "Checking failed" }, { status: 500 });
  }
}
