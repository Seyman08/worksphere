import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Liveness } from "@/lib/liveness";
import { checkJobUrl } from "./check";

type Row = { id: string; apply_url: string | null; original_url: string | null };

/**
 * Feeds that only ever list open jobs (company boards, and Himalayas, which
 * also asks us not to open its job pages): being in today's feed is the proof,
 * so their listings aren't page-checked.
 */
export const LIVE_BOARD_SOURCES = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "himalayas", "recruitee", "personio", "breezy", "usajobs", "jobtech", "weworkremotely", "reliefweb"];

/** Saves a check. A closed job is taken off Worksphere for good ("removed" isn't brought back by imports). */
export async function saveLiveness(admin: SupabaseClient, id: string, l: Liveness) {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { liveness_checked_at: now, liveness_result: l.result, liveness_note: l.reason.slice(0, 300) };
  if (l.result === "open") patch.last_verified_at = now;
  if (l.result === "closed") patch.status = "removed";
  await admin.from("opportunities").update(patch).eq("id", id).is("submitted_by", null);
}

/** Checks the apply link (where people actually go), then the listing's other link if the first can't be read. */
export async function checkOne(admin: SupabaseClient, row: Row, timeoutMs = 8000): Promise<Liveness> {
  const urls = [...new Set([row.apply_url, row.original_url].filter((u): u is string => Boolean(u)))];
  let l: Liveness = { result: "unknown", reason: "No link to check" };
  for (const url of urls) {
    l = await checkJobUrl(url, timeoutMs);
    if (l.result !== "unknown") break;
  }
  await saveLiveness(admin, row.id, l);
  return l;
}

/**
 * Runs several times a day. Listings stay off Discover until they're proven
 * open, so: newest never-checked first, then open ones whose proof (3 days)
 * is about to run out, then ones we couldn't read before.
 */
export async function runLivenessChecks(admin: SupabaseClient, opts: { budgetMs?: number; concurrency?: number; max?: number } = {}) {
  const { budgetMs = 270_000, concurrency = 16, max = 4000 } = opts;
  const started = Date.now();
  const cols = "id, apply_url, original_url";
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

  const { data: boards } = await admin.from("opportunity_sources").select("id").in("key", LIVE_BOARD_SOURCES);
  const boardIds = (boards ?? []).map((b) => b.id as string);
  const base = () => {
    const q = admin.from("opportunities").select(cols).eq("status", "active").is("submitted_by", null);
    return boardIds.length ? q.not("primary_source_id", "in", `(${boardIds.join(",")})`) : q;
  };

  const [{ data: fresh }, { data: expiring }, { data: retry }] = await Promise.all([
    base().is("liveness_checked_at", null).order("discovered_at", { ascending: false }).limit(max),
    base().eq("liveness_result", "open").lt("liveness_checked_at", hoursAgo(44)).order("liveness_checked_at", { ascending: true }).limit(max),
    base().eq("liveness_result", "unknown").lt("liveness_checked_at", hoursAgo(20)).order("liveness_checked_at", { ascending: true }).limit(Math.floor(max / 4)),
  ]);
  const seen = new Set<string>();
  const queue = [...(fresh ?? []), ...(expiring ?? []), ...(retry ?? [])].filter((r) => !seen.has(r.id) && seen.add(r.id)).slice(0, max) as Row[];

  const counts = { checked: 0, open: 0, closed: 0, unknown: 0 };
  let next = 0;
  async function worker() {
    while (next < queue.length && Date.now() - started < budgetMs) {
      const row = queue[next++]!;
      const l = await checkOne(admin, row).catch(() => ({ result: "unknown" as const, reason: "error" }));
      counts.checked++;
      counts[l.result]++;
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { ...counts, queued: queue.length };
}
