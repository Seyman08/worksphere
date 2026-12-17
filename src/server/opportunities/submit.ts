import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { submitOpportunitySchema } from "@/lib/validation/discovery";

export type SubmitValues = z.output<typeof submitOpportunitySchema>;

/**
 * Creates an opportunity the user found themselves (from the website form or
 * the browser extension). It's private to them and saved automatically.
 */
export async function insertSubmittedOpportunity(db: SupabaseClient, userId: string, v: SubmitValues): Promise<{ id: string } | { error: unknown }> {
  const { data: source } = await db.from("opportunity_sources").select("id").eq("key", "user_submitted").maybeSingle();
  const { data: opp, error } = await db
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
  if (error || !opp) return { error };

  const pay = v.pay_min !== null || v.pay_max !== null;
  let detailError = null;
  if (v.category === "freelance" || v.category === "gig") {
    ({ error: detailError } = await db.from("freelance_details").insert({
      opportunity_id: opp.id,
      payment_model: v.pay_period === "hour" ? "hourly" : pay ? "fixed" : null,
      budget_min: v.pay_period === "hour" ? null : v.pay_min,
      budget_max: v.pay_period === "hour" ? null : v.pay_max,
      hourly_min: v.pay_period === "hour" ? v.pay_min : null,
      hourly_max: v.pay_period === "hour" ? v.pay_max : null,
      currency: pay ? v.currency : null,
    }));
  } else if (v.category === "contract" || v.category === "consulting") {
    ({ error: detailError } = await db.from("contract_details").insert({
      opportunity_id: opp.id, rate_min: v.pay_min, rate_max: v.pay_max, rate_currency: pay ? v.currency : null, rate_period: pay ? v.pay_period : null,
    }));
  } else if (v.category === "internship") {
    ({ error: detailError } = await db.from("internship_details").insert({
      opportunity_id: opp.id, programme_type: "internship", stipend_min: v.pay_min, stipend_max: v.pay_max, stipend_currency: pay ? v.currency : null, stipend_period: pay ? v.pay_period : null,
    }));
  } else {
    ({ error: detailError } = await db.from("employment_details").insert({
      opportunity_id: opp.id, salary_min: v.pay_min, salary_max: v.pay_max, salary_currency: pay ? v.currency : null, salary_period: pay ? v.pay_period : null,
    }));
  }
  if (detailError) console.error("[opportunities] submit details", detailError);

  await db.from("saved_opportunities").insert({ user_id: userId, opportunity_id: opp.id });
  return { id: opp.id as string };
}
