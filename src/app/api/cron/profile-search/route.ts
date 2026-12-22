import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { refreshJobsForEveryone } from "@/server/ingestion/profile-search";
import { withJobLog } from "@/server/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily: searches the job APIs for the roles people on Worksphere are after. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    const result = await withJobLog("profile_job_search", () => refreshJobsForEveryone(createAdminClient()));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/profile-search]", error);
    return NextResponse.json({ ok: false, error: "Search failed" }, { status: 500 });
  }
}
