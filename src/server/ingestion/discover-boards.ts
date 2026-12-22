import type { SupabaseClient } from "@supabase/supabase-js";

/** Where each company-board connector keeps its list, and how many it may hold. */
const LISTS: Record<string, { field: string; max: number }> = {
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
    const fresh = found.filter((f) => f.ats === src.key && !have.has(f.board.toLowerCase()));
    const room = Math.max(0, max - list.length);
    if (!fresh.length || !room) continue;
    const next = [...list, ...fresh.slice(0, room).map((f) => ({ id: f.board, found: new Date().toISOString().slice(0, 10) }))];
    const { error: e } = await db.from("opportunity_sources").update({ config: { ...config, [field]: next } }).eq("id", src.id);
    if (e) log(`board discovery ${src.key}: ${e.message}`);
    else {
      added += next.length - list.length;
      log(`board discovery: +${next.length - list.length} ${src.key} boards`);
    }
  }
  return { added };
}
