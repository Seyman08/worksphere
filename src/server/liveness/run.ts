import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Liveness } from "@/lib/liveness";
import { checkJobUrl } from "./check";

type Row = { id: string; apply_url: string | null; original_url: string | null };

/** Saves a check. A closed job is taken off Worksphere for good ("removed" isn't brought back by imports). */
export async function saveLiveness(admin: SupabaseClient, id: string, l: Liveness) {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { liveness_checked_at: now, liveness_result: l.result, liveness_note: l.reason.slice(0, 300) };
  if (l.result === "open") patch.last_verified_at = now;
  if (l.result === "closed") patch.status = "removed";
  await admin.from("opportunities").update(patch).eq("id", id).is("submitted_by", null);
}

export async function checkOne(admin: SupabaseClient, row: Row): Promise<Liveness> {
  // The apply link is where people actually go, so check that first.
  const url = row.apply_url || row.original_url;
  const l = url ? await checkJobUrl(url) : { result: "unknown" as const, reason: "No link to check" };
  await saveLiveness(admin, row.id, l);
  return l;
}

/**
 * Daily: checks listings, oldest risk first. Listings over 18 days old are
 * re-checked every 2 days (Discover hides anything over 3 weeks that hasn't
 * been confirmed open in the last 3 days), then never-checked ones.
 */
export async function runLivenessChecks(admin: SupabaseClient, opts: { budgetMs?: number; concurrency?: number; max?: number } = {}) {
  const { budgetMs = 240_000, concurrency = 12, max = 3000 } = opts;
  const started = Date.now();
  const cols = "id, apply_url, original_url";
  const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const eighteenDaysAgo = new Date(Date.now() - 18 * 86_400_000).toISOString();

  const [{ data: old }, { data: fresh }] = await Promise.all([
    admin.from("opportunities").select(cols).eq("status", "active").is("submitted_by", null)
      .lt("discovered_at", eighteenDaysAgo)
      .or(`liveness_checked_at.is.null,liveness_checked_at.lt.${twoDaysAgo}`)
      .order("liveness_checked_at", { ascending: true, nullsFirst: true }).limit(max),
    admin.from("opportunities").select(cols).eq("status", "active").is("submitted_by", null)
      .is("liveness_checked_at", null)
      .order("discovered_at", { ascending: true }).limit(max),
  ]);
  const seen = new Set<string>();
  const queue = [...(old ?? []), ...(fresh ?? [])].filter((r) => !seen.has(r.id) && seen.add(r.id)).slice(0, max) as Row[];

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
