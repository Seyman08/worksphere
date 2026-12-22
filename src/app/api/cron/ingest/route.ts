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

const SOURCE_TIME_MS = 200_000; // fetching per job site; the rest of its 300 s is for saving
const PARENT_WAIT_MS = 255_000;

/** Marks runs that were cut off long ago (no finish time) as stopped, so Admin doesn't show them running forever. */
async function closeAbandonedRuns() {
  const cutoff = new Date(Date.now() - 15 * 60_000).toISOString();
  await createAdminClient()
    .from("source_sync_logs")
    .update({ finished_at: new Date().toISOString(), status: "failed", error_message: "Stopped before it finished (ran out of time)." })
    .is("finished_at", null)
    .lt("started_at", cutoff);
}

/** One job site, in its own run with its own time. */
async function runOne(key: string) {
  const results = await withJobLog("ingest", () => runIngestion({ only: [key], deadline: Date.now() + SOURCE_TIME_MS }));
  return NextResponse.json({ ok: !results.some((r) => r.status === "failed"), results });
}

/**
 * Called by Vercel Cron (see vercel.json). Requires CRON_SECRET.
 * A group run starts every job site in it at once, each in a run of its own,
 * so one slow site can't use up the time the others need.
 */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    const source = request.nextUrl.searchParams.get("source");
    if (source) {
      if (![...BOARD_SOURCES, ...FEED_SOURCES].includes(source)) return NextResponse.json({ error: "Unknown source" }, { status: 400 });
      return await runOne(source);
    }

    const group = request.nextUrl.searchParams.get("group");
    const keys = group === "boards" ? BOARD_SOURCES : group === "feeds" ? FEED_SOURCES : [...FEED_SOURCES, ...BOARD_SOURCES];
    await closeAbandonedRuns().catch(() => null);
    if (group !== "feeds") await withJobLog("discover_boards", () => discoverCompanyBoards(createAdminClient())).catch(() => null);

    const auth = request.headers.get("authorization") ?? "";
    const origin = request.nextUrl.origin;
    const settled = await Promise.allSettled(
      keys.map(async (key) => {
        const res = await fetch(`${origin}/api/cron/ingest?source=${key}`, {
          headers: { authorization: auth },
          cache: "no-store",
          signal: AbortSignal.timeout(PARENT_WAIT_MS),
        });
        const body = (await res.json().catch(() => ({}))) as { results?: unknown[] };
        return body.results ?? [{ source: key, status: res.ok ? "succeeded" : "failed", message: `HTTP ${res.status}` }];
      }),
    );
    const results = settled.flatMap((r, i) =>
      r.status === "fulfilled" ? r.value : [{ source: keys[i], status: "running", message: "Still running when this check finished; it saves on its own." }],
    ) as { source: string; status: string }[];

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
