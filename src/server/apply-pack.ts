import "server-only";
import { getEntitlements } from "@/lib/entitlements";
import { kindForCategory } from "@/lib/pipeline";
import { createClient } from "@/lib/supabase/server";
import { bestMatches, type ScoredRow } from "@/server/discovery";

const PREPARING = new Set(["saved", "preparing", "evaluating", "proposal_drafting"]);

export type PackItem = {
  row: ScoredRow;
  kind: "employment" | "freelance";
  state: "new" | "ready" | "applied";
  recordId: string | null;
};

/** How many jobs a day: Premium 10, Pro 5, Free 3 (everyone gets 10 while it's free). */
export function packSize(features: Record<string, boolean | undefined>): number {
  if (features.email_integrations) return 10;
  if (features.ai_cv) return 5;
  return 3;
}

/**
 * Today's pack: their best open matches, with whether each is untouched,
 * ready (a tailored CV or letter exists) or already applied for. Jobs they've
 * already applied to before today stay out, so the pack is always fresh work.
 */
export async function loadApplyPack(userId: string): Promise<{ items: PackItem[]; size: number; profileIsEmpty: boolean }> {
  const supabase = await createClient();
  const [ent, matches] = await Promise.all([getEntitlements(supabase, userId), bestMatches(userId, 30)]);
  const size = packSize(ent.features as Record<string, boolean | undefined>);
  const ids = matches.rows.map((r) => r.id);
  if (!ids.length) return { items: [], size, profileIsEmpty: matches.profileIsEmpty };

  const { data: records } = await supabase
    .from("applications")
    .select("id, opportunity_id, status, updated_at")
    .eq("user_id", userId)
    .in("opportunity_id", ids)
    .is("deleted_at", null);
  const byOpp = new Map((records ?? []).map((r) => [r.opportunity_id as string, r]));
  const recordIds = (records ?? []).map((r) => r.id as string);
  const { data: gens } = recordIds.length
    ? await supabase.from("ai_generations").select("application_id").eq("user_id", userId).in("application_id", recordIds).in("kind", ["cv_tailoring", "cover_letter", "proposal"]).in("status", ["draft", "approved"])
    : { data: [] };
  const prepared = new Set((gens ?? []).map((g) => g.application_id as string));
  const today = new Date().toISOString().slice(0, 10);

  const items: PackItem[] = [];
  for (const row of matches.rows) {
    const rec = byOpp.get(row.id);
    const applied = rec ? !PREPARING.has(rec.status as string) : false;
    // Applied before today: done, not part of today's work.
    if (applied && String(rec!.updated_at).slice(0, 10) < today) continue;
    items.push({
      row,
      kind: kindForCategory(row.category) === "freelance" ? "freelance" : "employment",
      state: applied ? "applied" : rec && prepared.has(rec.id as string) ? "ready" : "new",
      recordId: (rec?.id as string) ?? null,
    });
    if (items.length >= size) break;
  }
  return { items, size, profileIsEmpty: matches.profileIsEmpty };
}
