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
const FEED_SOURCES = ["remoteok", "jobicy", "remotive", "arbeitnow", "arbeitnow_uk", "reed", "adzuna", "jooble", "himalayas", "usajobs", "jobtech", "weworkremotely", "reliefweb"];
export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const SOURCE_TIME_MS = 200_000; // fetching per job site; the rest of its 300 s is for saving
const SAVE_BY_MS = 280_000; // stop saving here, so the run finishes and logs before the 300 s cut-off

/** Big company-board lists split into parts, each with its own cron (?source=greenhouse&part=1..6). */
const PARTS: Record<string, number> = { greenhouse: 6 };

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
async function runOne(key: string, partParam: string | null) {
  const count = PARTS[key];
  const n = Number(partParam);
  // A split list never runs whole (it can't finish in time): without a part, take the hour's turn.
  const part = count ? { index: Number.isInteger(n) && n >= 1 && n <= count ? n - 1 : Math.floor(Date.now() / 3_600_000) % count, count } : undefined;
  const start = Date.now();
  const results = await withJobLog("ingest", () => runIngestion({ only: [key], deadline: start + SOURCE_TIME_MS, saveBy: start + SAVE_BY_MS, part }));
  return NextResponse.json({ ok: !results.some((r) => r.status === "failed"), results });
}

/**
 * Called by Vercel Cron (see vercel.json). Requires CRON_SECRET.
 * Each job site has its own times in vercel.json (?source=…), a few minutes
 * apart, so the database never has to save every site at once.
 * ?step=prepare tidies old runs and finds new company boards first;
 * ?step=notify sends alerts once the sites are in.
 */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    const source = request.nextUrl.searchParams.get("source");
    if (source) {
      if (![...BOARD_SOURCES, ...FEED_SOURCES].includes(source)) return NextResponse.json({ error: "Unknown source" }, { status: 400 });
      return await runOne(source, request.nextUrl.searchParams.get("part"));
    }

    const step = request.nextUrl.searchParams.get("step");
    if (step === "prepare" || step === "notify") {
      // Only fresh jobs: close anything posted more than 3 weeks ago.
      await withJobLog("expire_stale", async () => {
        // Small batches, for up to a minute. When the database is slow (e.g. its
        // disk budget is used up), a batch can hit the time limit: then it tries
        // a smaller one, and stops quietly if even that fails. The next run
        // carries on, and new listings are closed as they come in anyway.
        const admin = createAdminClient();
        const until = Date.now() + 60_000;
        let closed = 0;
        let size = 200;
        let slowed = false;
        for (;;) {
          const { data, error } = await admin.rpc("expire_stale_listings", { p_limit: size });
          if (error) {
            if (!/statement timeout|canceling statement/i.test(error.message)) throw new Error(error.message);
            slowed = true;
            if (size <= 25 || Date.now() > until) break;
            size = Math.max(25, Math.floor(size / 2));
            continue;
          }
          const n = Number(data ?? 0);
          closed += n;
          if (n < size || Date.now() > until) break;
        }
        return { closed, batch: size, slowed };
      }).catch(() => null);
    }
    if (step === "prepare") {
      await closeAbandonedRuns().catch(() => null);
      // Keep the database small: old closed jobs nobody used, and old logs.
      const pruned = await withJobLog("prune_old_data", async () => {
        const { data, error } = await createAdminClient().rpc("prune_old_data", { p_limit: 1000 });
        if (error) throw new Error(error.message);
        return data;
      }).catch(() => null);
      const boards = await withJobLog("discover_boards", () => discoverCompanyBoards(createAdminClient())).catch(() => null);
      return NextResponse.json({ ok: true, pruned, boards });
    }
    if (step === "notify") {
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
      return NextResponse.json({ ok: true, alerts, follows, expiredPosts });
    }
    return NextResponse.json({ error: "Say which: ?source=<key>, ?step=prepare or ?step=notify" }, { status: 400 });
  } catch (error) {
    console.error("[cron/ingest]", error);
    return NextResponse.json({ ok: false, error: "Ingestion failed" }, { status: 500 });
  }
}
