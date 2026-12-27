import type { SupabaseClient } from "@supabase/supabase-js";

/** Where each company-board connector keeps its list, and how many it may hold. */
export const LISTS: Record<string, { field: string; max: number }> = {
  greenhouse: { field: "boards", max: 900 },
  lever: { field: "sites", max: 500 },
  ashby: { field: "boards", max: 500 },
  workable: { field: "accounts", max: 700 },
  smartrecruiters: { field: "companies", max: 150 },
  recruitee: { field: "companies", max: 500 },
  personio: { field: "companies", max: 500 },
  breezy: { field: "companies", max: 500 },
};

/**
 * Adds company job boards found in the links of jobs we already have, so every
 * company we've seen hiring gets its whole board loaded from then on. A board
 * that stops working is reported in the sync log and skipped.
 */
export async function discoverCompanyBoards(db: SupabaseClient, log: (m: string) => void = console.log) {
  const { data, error } = await db.rpc("discover_ats_boards");
  if (error) {
    log(`board discovery: ${error.message}`);
    return { added: 0 };
  }
  const found = (data ?? []) as { ats: string; board: string; seen: number }[];
  const { data: sources } = await db.from("opportunity_sources").select("id, key, config").in("key", Object.keys(LISTS));
  let added = 0;
  for (const src of sources ?? []) {
    const { field, max } = LISTS[src.key as string]!;
    const config = { ...((src.config as Record<string, unknown>) ?? {}) };
    const list = (Array.isArray(config[field]) ? (config[field] as unknown[]) : []).map((b) => (typeof b === "string" ? { id: b } : (b as { id: string })));
    const have = new Set(list.map((b) => String(b.id).toLowerCase()));
    // Greenhouse EU boards are kept in the greenhouse list with region "eu".
    const matches = (f: { ats: string }) => f.ats === src.key || (src.key === "greenhouse" && f.ats === "greenhouse-eu");
    const fresh = found.filter((f) => matches(f) && !have.has(f.board.toLowerCase()));
    const room = Math.max(0, max - list.length);
    if (!fresh.length || !room) continue;
    const found_ = new Date().toISOString().slice(0, 10);
    const next = [...list, ...fresh.slice(0, room).map((f) => (f.ats === "greenhouse-eu" ? { id: f.board, region: "eu", found: found_ } : { id: f.board, found: found_ }))];
    const { error: e } = await db.from("opportunity_sources").update({ config: { ...config, [field]: next } }).eq("id", src.id);
    if (e) log(`board discovery ${src.key}: ${e.message}`);
    else {
      added += next.length - list.length;
      log(`board discovery: +${next.length - list.length} ${src.key} boards`);
    }
  }
  return { added };
}

/** Days of runs (twice a day) a company board may fail in a row before it's dropped. */
const DROP_AFTER = 14;

/**
 * After a run: counts each company board's failures in a row and drops ones
 * that have failed for about a week (gone, renamed, or never existed). If
 * nearly every board failed at once, that's an outage, so nothing is counted.
 */
export function pruneBoards(sourceKey: string, config: Record<string, unknown>, failed: string[], checked?: string[]): Record<string, unknown> | null {
  const spec = LISTS[sourceKey];
  if (!spec) return null;
  const list = (Array.isArray(config[spec.field]) ? (config[spec.field] as unknown[]) : []).map((b) => (typeof b === "string" ? { id: b } : (b as { id: string })));
  if (!list.length) return null;
  // A run that covered only part of the list (see boardPart) only counts its own boards.
  const inRun = checked ? new Set(checked.map((c) => c.toLowerCase())) : null;
  const ranOver = inRun ? list.filter((b) => inRun.has(String(b.id).toLowerCase())) : list;
  const bad = new Set(failed.filter(Boolean).map((f) => f.toLowerCase()));
  if (ranOver.length >= 5 && bad.size >= ranOver.length * 0.8) return null;
  const fails: Record<string, number> = { ...((config.boardFails as Record<string, number>) ?? {}) };
  for (const b of ranOver) {
    const id = String(b.id).toLowerCase();
    if (bad.has(id)) fails[id] = (fails[id] ?? 0) + 1;
    else delete fails[id];
  }
  const keep = list.filter((b) => (fails[String(b.id).toLowerCase()] ?? 0) < DROP_AFTER);
  for (const id of Object.keys(fails)) if (!keep.some((b) => String(b.id).toLowerCase() === id)) delete fails[id];
  return { ...config, [spec.field]: keep, boardFails: fails };
}

/** Which of `count` parts a board belongs to: stable, so each board always lands in the same part. */
export function boardPartOf(id: string, count: number): number {
  let h = 2166136261;
  for (const ch of id.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h % count;
}

/**
 * Splits a big board list (Greenhouse has ~900) across several runs, so each
 * run can fetch and save its share inside the time limit. Returns the config
 * for this part, the boards in it, and the boards left to other parts.
 */
export function boardPart(sourceKey: string, config: Record<string, unknown>, part: { index: number; count: number }) {
  const spec = LISTS[sourceKey];
  if (!spec || part.count < 2) return null;
  const list = Array.isArray(config[spec.field]) ? (config[spec.field] as unknown[]) : [];
  const idOf = (b: unknown) => String(typeof b === "string" ? b : ((b as { id?: string })?.id ?? ""));
  const mine = list.filter((b) => boardPartOf(idOf(b), part.count) === part.index);
  const others = list.filter((b) => boardPartOf(idOf(b), part.count) !== part.index);
  return { config: { ...config, [spec.field]: mine }, ids: mine.map(idOf), otherIds: others.map(idOf).filter(Boolean) };
}
