"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements, withinLimit } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { reportSchema, submitOpportunitySchema } from "@/lib/validation/discovery";

const idSchema = z.uuid();
const EXPIRED = "Your session has expired. Please sign in again.";

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

export async function setSaved(opportunityId: string, save: boolean): Promise<ActionResult<{ saved: boolean }>> {
  if (!idSchema.safeParse(opportunityId).success) return fail("That opportunity no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  if (!save) {
    const { error } = await supabase.from("saved_opportunities").delete().eq("user_id", userId).eq("opportunity_id", opportunityId);
    if (error) return fail("We couldn't update your saved list. Please try again.");
  } else {
    const [{ count }, entitlements] = await Promise.all([
      supabase.from("saved_opportunities").select("id", { count: "exact", head: true }).eq("user_id", userId),
      getEntitlements(supabase, userId),
    ]);
    if (!withinLimit(entitlements.limits, "saved_opportunities", count ?? 0)) {
      return fail(`You've reached the ${entitlements.limits.saved_opportunities ?? 0} saved opportunities on your plan. Remove some to save more.`);
    }
    const { error } = await supabase.from("saved_opportunities").insert({ user_id: userId, opportunity_id: opportunityId });
    // Already saved (e.g. double click): treat as success.
    if (error && error.code !== "23505") return fail("We couldn't save that. Please try again.");
    if (!error) await supabase.from("user_activity").insert({ user_id: userId, action: "opportunity.saved", entity_type: "opportunity", entity_id: opportunityId });
  }
  revalidatePath("/saved");
  revalidatePath("/overview");
  return { ok: true, data: { saved: save }, message: save ? "Saved." : "Removed from saved." };
}

export async function reportOpportunity(opportunityId: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(opportunityId).success) return fail("That opportunity no longer exists.");
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("Choose a reason.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  const { error } = await supabase.from("opportunity_reports").insert({
    opportunity_id: opportunityId,
    user_id: userId,
    reason: parsed.data.reason,
    details: parsed.data.details,
  });
  if (error?.code === "23505") return { ok: true, message: "You've already reported this listing. We'll review it." };
  if (error) return fail("We couldn't send your report. Please try again.");
  return { ok: true, message: "Thanks. We'll review this listing." };
}

export async function submitOpportunity(input: unknown): Promise<ActionResult> {
  const parsed = submitOpportunitySchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const v = parsed.data;

  const { data: source } = await supabase.from("opportunity_sources").select("id").eq("key", "user_submitted").maybeSingle();
  const { data: opp, error } = await supabase
    .from("opportunities")
    .insert({
      category: v.category,
      title: v.title,
      organisation_name: v.organisation_name,
      description: v.description,
      country: v.country,
      location_text: v.location_text,
      arrangement: v.arrangement,
      original_url: v.url,
      apply_url: v.url,
      deadline_at: v.deadline,
      published_at: new Date().toISOString(),
      primary_source_id: source?.id ?? null,
      is_user_submitted: true,
      submitted_by: userId,
      dedupe_key: `user:${crypto.randomUUID()}`,
      risk_status: "information_available",
    })
    .select("id")
    .single();
  if (error || !opp) {
    console.error("[discover] submit", error);
    return fail("We couldn't add that opportunity. Please try again.");
  }

  const pay = v.pay_min !== null || v.pay_max !== null;
  let detailError = null;
  if (v.category === "freelance" || v.category === "gig") {
    ({ error: detailError } = await supabase.from("freelance_details").insert({
      opportunity_id: opp.id,
      payment_model: v.pay_period === "hour" ? "hourly" : pay ? "fixed" : null,
      budget_min: v.pay_period === "hour" ? null : v.pay_min,
      budget_max: v.pay_period === "hour" ? null : v.pay_max,
      hourly_min: v.pay_period === "hour" ? v.pay_min : null,
      hourly_max: v.pay_period === "hour" ? v.pay_max : null,
      currency: pay ? v.currency : null,
    }));
  } else if (v.category === "contract" || v.category === "consulting") {
    ({ error: detailError } = await supabase.from("contract_details").insert({
      opportunity_id: opp.id, rate_min: v.pay_min, rate_max: v.pay_max, rate_currency: pay ? v.currency : null, rate_period: pay ? v.pay_period : null,
    }));
  } else if (v.category === "internship") {
    ({ error: detailError } = await supabase.from("internship_details").insert({
      opportunity_id: opp.id, programme_type: "internship", stipend_min: v.pay_min, stipend_max: v.pay_max, stipend_currency: pay ? v.currency : null, stipend_period: pay ? v.pay_period : null,
    }));
  } else {
    ({ error: detailError } = await supabase.from("employment_details").insert({
      opportunity_id: opp.id, salary_min: v.pay_min, salary_max: v.pay_max, salary_currency: pay ? v.currency : null, salary_period: pay ? v.pay_period : null,
    }));
  }
  if (detailError) console.error("[discover] submit details", detailError);

  // Saved automatically: the user added it because they want to track it.
  await supabase.from("saved_opportunities").insert({ user_id: userId, opportunity_id: opp.id });
  revalidatePath("/saved");
  redirect(`/discover/${opp.id}?added=1`);
}

export async function deleteSubmitted(opportunityId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(opportunityId).success) return fail("That opportunity no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("opportunities").delete().eq("id", opportunityId).eq("submitted_by", userId).eq("is_user_submitted", true);
  if (error) return fail("We couldn't delete that. Please try again.");
  revalidatePath("/saved");
  redirect("/saved");
}
