import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normaliseSupabaseUrl } from "@/lib/env";
import { ADAPTERS, missingEnv } from "./adapters";
import { OUT_OF_TIME, createFetchJson } from "./http";
import { boardPart, pruneBoards } from "./discover-boards";
import { toIngestItem } from "./transform";
import type { FetchJson, IngestItem } from "./types";

export type SourceResult = {
  source: string;
  status: "succeeded" | "partial" | "failed" | "skipped";
  fetched: number;
  created: number;
  updated: number;
  unchanged: number;
  duplicates: number;
  invalid: number;
  expired: number;
  message?: string;
};

const BATCH_SIZE = 100;
const SMALL_BATCH = 20;
/** A run that didn't fully succeed may go again after this long. */
const RETRY_AFTER_MS = 10 * 60_000;

export function createServiceClient(): SupabaseClient {
  const url = normaliseSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Ingestion needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

type SourceRow = { id: string; key: string; status: string; config: Record<string, unknown>; poll_interval_minutes: number; last_synced_at: string | null; consecutive_failures: number };

/**
 * Runs every active source that is due (or the named ones, when forced).
 * Each source is isolated: one failing source never stops the others.
 */
export async function runIngestion(options: {
  db?: SupabaseClient;
  fetchJson?: FetchJson;
  only?: string[];
  force?: boolean;
  log?: (msg: string) => void;
  /** When to stop fetching (ms since epoch), leaving time to save what was fetched. */
  deadline?: number;
  /** When to stop saving (ms since epoch), so the run ends cleanly before it's cut off. */
  saveBy?: number;
  /** Run only this share of a big company-board list (index from 0). */
  part?: { index: number; count: number };
} = {}): Promise<SourceResult[]> {
  const db = options.db ?? createServiceClient();
  const fetchJson = options.fetchJson ?? createFetchJson({ deadline: options.deadline });
  const log = options.log ?? ((m: string) => console.log(`[ingest] ${m}`));

  const { data: sources, error } = await db
    .from("opportunity_sources")
    .select("id, key, status, config, poll_interval_minutes, last_synced_at, consecutive_failures")
    .neq("kind", "user_submitted");
  if (error) throw new Error(`Could not load sources: ${error.message}`);

  // The latest run of each source: one that didn't fully succeed can try again sooner.
  const { data: recentLogs } = await db.from("source_sync_logs").select("source_id, status").order("started_at", { ascending: false }).limit(300);
  const lastStatus = new Map<string, string>();
  for (const l of (recentLogs ?? []) as { source_id: string; status: string }[]) if (!lastStatus.has(l.source_id)) lastStatus.set(l.source_id, l.status);

  const results: SourceResult[] = [];
  for (const source of (sources ?? []) as SourceRow[]) {
    if (options.only?.length && !options.only.includes(source.key)) continue;
    const adapter = ADAPTERS[source.key];
    const base = { source: source.key, fetched: 0, created: 0, updated: 0, unchanged: 0, duplicates: 0, invalid: 0, expired: 0 };

    if (!adapter) {
      results.push({ ...base, status: "skipped", message: "No connector for this source." });
      continue;
    }
    const missing = missingEnv(source.key);
    if (missing.length) {
      results.push({ ...base, status: "skipped", message: `Add ${missing.join(" and ")} to your environment to use this source.` });
      continue;
    }
    if (source.status !== "active") {
      results.push({ ...base, status: "skipped", message: `Status is ${source.status}; not syncing.` });
      continue;
    }
    const since = source.last_synced_at ? Date.now() - Date.parse(source.last_synced_at) : Infinity;
    const unfinished = ["partial", "failed", "running"].includes(lastStatus.get(source.id) ?? "");
    const due = since >= source.poll_interval_minutes * 60_000 || (unfinished && since >= RETRY_AFTER_MS);
    // A part of a split list has its own schedule, so it's always due.
    if (!due && !options.force && !options.part) {
      results.push({ ...base, status: "skipped", message: "Not due yet." });
      continue;
    }
    results.push(await syncSource(db, source, adapter, fetchJson, log, { saveBy: options.saveBy, part: options.part }));
  }
  return results;
}

async function syncSource(
  db: SupabaseClient,
  source: SourceRow,
  adapter: (typeof ADAPTERS)[string],
  fetchJson: FetchJson,
  log: (msg: string) => void,
  run: { saveBy?: number; part?: { index: number; count: number } } = {},
): Promise<SourceResult> {
  const split = run.part ? boardPart(source.key, source.config ?? {}, run.part) : null;
  const result: SourceResult = { source: source.key, status: "succeeded", fetched: 0, created: 0, updated: 0, unchanged: 0, duplicates: 0, invalid: 0, expired: 0 };
  const started = new Date();
  const { data: syncLog } = await db.from("source_sync_logs").insert({ source_id: source.id, started_at: started.toISOString() }).select("id").single();
  const errors: string[] = [];
  const failedBoards: string[] = [];
  // Boards not reached before time ran out: left alone this run, and not counted as failing.
  const unreachedBoards: string[] = [];
  const busyBoards: string[] = [];
  let ranOutOfTime = false;

  try {
    const listings = await adapter.fetchListings(
      split?.config ?? source.config ?? {},
      fetchJson,
      (m) => {
        log(m);
        errors.push(m);
      },
      (m, boardId) => {
        if (m.includes(OUT_OF_TIME)) {
          ranOutOfTime = true;
          unreachedBoards.push(boardId ?? "");
          return;
        }
        // "Too many requests" means the site was busy, not that the board is gone:
        // leave it for the next run instead of counting it towards being dropped.
        if (/responded 429\b/.test(m) && boardId) {
          busyBoards.push(boardId);
          unreachedBoards.push(boardId);
          return;
        }
        log(`FAILED ${m}`);
        errors.push(m);
        failedBoards.push(boardId ?? "");
      },
    );
    const notes: string[] = [];
    if (failedBoards.length) {
      const named = failedBoards.filter(Boolean);
      const first = errors.find((e) => e !== OUT_OF_TIME);
      notes.push(`${failedBoards.length} ${named.length ? `board(s) failed: ${named.slice(0, 20).join(", ")}` : "request(s) failed"}${first ? ` (first: ${first.slice(0, 160)})` : ""}.`);
    }
    if (busyBoards.length) notes.push(`${busyBoards.length} board(s) were busy (too many requests); they'll be tried next run.`);
    if (ranOutOfTime) notes.push(`Ran out of time${unreachedBoards.filter(Boolean).length ? `; ${unreachedBoards.filter(Boolean).length} board(s) left for the next run` : ""}.`);
    if (ranOutOfTime) errors.push(OUT_OF_TIME);
    if (notes.length) result.message = notes.join(" ");
    result.fetched = listings.length;
    log(`${source.key}: fetched ${listings.length} listing(s)`);

    const items: IngestItem[] = [];
    let savedAllSeen = true;
    const seen = new Set<string>();
    for (const listing of listings) {
      const item = toIngestItem(listing);
      if (!item) {
        result.invalid++;
        continue;
      }
      // Search-based sources return the same job for several queries.
      if (seen.has(item.external_id)) continue;
      seen.add(item.external_id);
      items.push(item);
    }

    // Jobs we already have, unchanged, are marked as seen in one quick step
    // (only ids and fingerprints are sent); only new and changed jobs are then
    // saved in full, new ones first, company by company in turn, so if time
    // runs out every company still has its new jobs in.
    const sorted = await splitKnown(db, source.id, items, run.saveBy);
    result.unchanged += sorted.unchanged;
    items.length = 0;
    items.push(...takeTurnsByBoard(sorted.fresh), ...takeTurnsByBoard(sorted.changed));
    if (!sorted.complete) savedAllSeen = false;

    const save = async (batch: IngestItem[]) => {
      const { data, error } = await db.rpc("ingest_batch", { p_source: source.id, p_items: batch });
      if (error) return error.message;
      const counts = data as { created: number; updated: number; unchanged: number; duplicates: number };
      result.created += counts.created;
      result.updated += counts.updated;
      result.unchanged += counts.unchanged;
      result.duplicates += counts.duplicates;
      return null;
    };
    let firstSaveError: string | null = null;
    let savedAll = true;
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      // Out of time to save: stop cleanly; the rest come in on the next run.
      if (run.saveBy && Date.now() > run.saveBy) {
        savedAll = false;
        result.status = "partial";
        result.message = [result.message, `Saved ${i} of ${items.length}; the rest come in on the next run.`].filter(Boolean).join(" ");
        break;
      }
      const batch = items.slice(i, i + BATCH_SIZE);
      let error = await save(batch);
      // A busy database can time out on a big batch: try again in smaller pieces.
      if (error) {
        error = null;
        for (let j = 0; j < batch.length; j += SMALL_BATCH) {
          const e = await save(batch.slice(j, j + SMALL_BATCH));
          if (e) error = e;
        }
      }
      if (error) {
        result.status = "partial";
        firstSaveError ??= error;
        errors.push(`Batch ${i / BATCH_SIZE + 1}: ${error}`);
      }
    }
    if (firstSaveError) result.message = [result.message, `Some jobs didn't save: ${firstSaveError.slice(0, 200)}`].filter(Boolean).join(" ");

    // A cut-short fetch we can't pin to a board means the list is incomplete: close nothing this time.
    const incomplete = ranOutOfTime && unreachedBoards.some((b) => !b);
    if (result.status === "succeeded" && !incomplete && savedAll && savedAllSeen) {
      const { data: expired, error } = await db.rpc("expire_stale_opportunities", {
        p_source: source.id,
        p_run_started: started.toISOString(),
        p_complete_feed: adapter.completeFeed,
        p_max_age_days: adapter.maxAgeDays,
        // Boards in other parts weren't fetched this run: leave their jobs alone.
        p_skip_prefixes: [...failedBoards, ...unreachedBoards, ...(split?.otherIds ?? [])].filter(Boolean).map((b) => `${b}:`),
      });
      if (error) errors.push(`Expiry: ${error.message}`);
      else result.expired = Number(expired ?? 0);
    }

    if ((failedBoards.length || ranOutOfTime || busyBoards.length) && result.status === "succeeded") result.status = "partial";
    // Company boards that keep failing (gone or renamed) are dropped after about a week.
    const pruned = pruneBoards(source.key, source.config ?? {}, failedBoards, split?.ids);
    await db
      .from("opportunity_sources")
      .update({ last_synced_at: new Date().toISOString(), last_success_at: new Date().toISOString(), consecutive_failures: 0, ...(pruned ? { config: pruned } : {}) })
      .eq("id", source.id);
  } catch (error) {
    result.status = "failed";
    result.message = (error as Error).message;
    errors.push(result.message);
    await db
      .from("opportunity_sources")
      .update({ last_synced_at: new Date().toISOString(), consecutive_failures: source.consecutive_failures + 1 })
      .eq("id", source.id);
  }

  if (syncLog?.id) {
    await db
      .from("source_sync_logs")
      .update({
        finished_at: new Date().toISOString(),
        status: result.status,
        fetched_count: result.fetched,
        created_count: result.created,
        updated_count: result.updated + result.unchanged,
        duplicate_count: result.duplicates,
        invalid_count: result.invalid,
        expired_count: result.expired,
        error_message: errors.length ? errors.slice(0, 5).join(" | ").slice(0, 2000) : null,
      })
      .eq("id", syncLog.id);
  }
  log(`${source.key}: ${result.status} (new ${result.created}, updated ${result.updated}, unchanged ${result.unchanged}, duplicates ${result.duplicates}, expired ${result.expired})`);
  return result;
}

/**
 * One job from each company board, then the next round, and so on. Jobs from a
 * feed with no boards keep their order. Board = the part of the id before ":".
 */
export function takeTurnsByBoard<T extends { external_id: string }>(items: T[]): T[] {
  const byBoard = new Map<string, T[]>();
  for (const item of items) {
    const cut = item.external_id.indexOf(":");
    const board = cut > 0 ? item.external_id.slice(0, cut) : "";
    const list = byBoard.get(board);
    if (list) list.push(item);
    else byBoard.set(board, [item]);
  }
  if (byBoard.size < 2) return items;
  const queues = [...byBoard.values()];
  const out: T[] = [];
  for (let round = 0; out.length < items.length; round++) for (const q of queues) if (round < q.length) out.push(q[round]!);
  return out;
}

const SEEN_CHUNK = 2000;

/**
 * Sorts a run's jobs into new, changed and unchanged, marking the unchanged
 * ones as seen on the way. If the quick check isn't available (or fails),
 * everything is treated as needing a full save, as before.
 */
async function splitKnown(db: SupabaseClient, sourceId: string, items: IngestItem[], saveBy?: number) {
  const byId = new Map(items.map((i) => [i.external_id, i]));
  const fresh: IngestItem[] = [];
  const changed: IngestItem[] = [];
  let unchanged = 0;
  let complete = true;
  for (let i = 0; i < items.length; i += SEEN_CHUNK) {
    const chunk = items.slice(i, i + SEEN_CHUNK);
    if (saveBy && Date.now() > saveBy) {
      // No time to check the rest: they count as not seen this run.
      complete = false;
      break;
    }
    const { data, error } = await db.rpc("ingest_seen", {
      p_source: sourceId,
      p_items: chunk.map((c) => ({ external_id: c.external_id, content_hash: c.content_hash })),
    });
    if (error || !data) {
      // Fall back to saving these in full.
      changed.push(...chunk);
      continue;
    }
    const r = data as { unchanged: number; new: string[]; changed: string[] };
    unchanged += Number(r.unchanged ?? 0);
    for (const id of r.new ?? []) {
      const item = byId.get(id);
      if (item) fresh.push(item);
    }
    for (const id of r.changed ?? []) {
      const item = byId.get(id);
      if (item) changed.push(item);
    }
  }
  return { fresh, changed, unchanged, complete };
}
