import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { withJobLog } from "@/server/jobs";
import { discoverCompanyBoards } from "@/server/ingestion/discover-boards";
import { runIngestion } from "@/server/ingestion/run";
import { runJobAlerts } from "@/server/alerts/run";
import { notifyCompanyFollowers } from "@/server/companies/notify";

export const dynamic = "force-dynamic";

const BOARD_SOURCES = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "recruitee", "personio", "breezy"];
const FEED_SOURCES = ["remoteok", "jobicy", "remotive", "arbeitnow", "arbeitnow_uk", "reed", "adzuna", "jooble", "himalayas", "usajobs"];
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
    // Two groups so each fits in one run: job sites ("feeds") and company boards.
    const group = request.nextUrl.searchParams.get("group");
    const only = group === "boards" ? BOARD_SOURCES : group === "feeds" ? FEED_SOURCES : undefined;
    if (group === "boards") await withJobLog("discover_boards", () => discoverCompanyBoards(createAdminClient())).catch(() => null);
    const results = await withJobLog("ingest", () => runIngestion({ only }));
    // New listings are in: tell people whose alerts match.
    const alerts = await withJobLog("job_alerts", () => runJobAlerts()).catch(() => null);
    // New jobs at companies people follow.
    const follows = await withJobLog("company_follows", () => notifyCompanyFollowers(createAdminClient())).catch(() => null);
    // Worksphere job posts past their 30 days come down.
    const expiredPosts = await withJobLog("expire_job_posts", async () => {
      const { data, error } = await createAdminClient().rpc("expire_job_posts");
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    }).catch(() => null);
    return NextResponse.json({ ok: !results.some((r) => r.status === "failed"), results, alerts, follows, expiredPosts });
  } catch (error) {
    console.error("[cron/ingest]", error);
    return NextResponse.json({ ok: false, error: "Ingestion failed" }, { status: 500 });
  }
}
