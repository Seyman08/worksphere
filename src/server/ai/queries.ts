import "server-only";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import type { Generation } from "@/components/ai/draft-review";
import { isAiConfigured } from "./provider";

export type AiStatus = { available: boolean; reason?: string; remaining?: number };

/** Can this user run AI right now, and if not, why not (in plain words)? */
export async function aiStatus(userId: string, feature: "ai_cv" | "ai_proposals"): Promise<AiStatus> {
  if (!isAiConfigured()) return { available: false, reason: "AI drafting isn't switched on for this site yet. The site owner needs to add an AI provider key." };
  const supabase = await createClient();
  const [entitlements, { data: used }] = await Promise.all([getEntitlements(supabase, userId), supabase.rpc("my_ai_usage_this_month")]);
  if (!entitlements.features[feature]) {
    return { available: false, reason: `AI ${feature === "ai_proposals" ? "proposal writing" : "CV and cover letter help"} is included in the Pro and Premium plans.` };
  }
  const monthly = entitlements.limits.ai_generations_monthly ?? 0;
  const remaining = Math.max(0, monthly - Number(used ?? 0));
  if (remaining === 0)
    return { available: false, reason: monthly ? `You've used all ${monthly} AI uses this month. They reset on the 1st. Invite friends to get more.` : "AI help isn't switched on for your account." };
  return { available: true, remaining };
}

const COLUMNS = "id, kind, status, output, output_structured, warnings, created_at, model, application_id, document_version_id";

export async function loadGenerations(userId: string, filter: { applicationId?: string; documentVersionId?: string; limit?: number }) {
  const supabase = await createClient();
  // Interview practice lives on the coach page, not in the drafts list.
  let q = supabase.from("ai_generations").select(COLUMNS).eq("user_id", userId).in("status", ["draft", "approved"]).neq("kind", "interview_practice");
  if (filter.applicationId) q = q.eq("application_id", filter.applicationId);
  if (filter.documentVersionId) q = q.eq("document_version_id", filter.documentVersionId);
  const { data } = await q.order("created_at", { ascending: false }).limit(filter.limit ?? 20);
  return (data ?? []).map((g) => ({ ...g, warnings: Array.isArray(g.warnings) ? g.warnings : [] })) as unknown as (Generation & {
    application_id: string | null;
    document_version_id: string | null;
  })[];
}

export async function loadProfileSkillNames(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("profile_skills").select("skill:skills(name)").eq("user_id", userId);
  return (data ?? []).flatMap((row) => {
    const skill = row.skill as unknown as { name: string } | { name: string }[] | null;
    return (Array.isArray(skill) ? skill : skill ? [skill] : []).map((x) => x.name);
  });
}
