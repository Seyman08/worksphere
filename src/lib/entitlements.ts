import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { billingConfigured } from "./billing";
import type { Features, Limits } from "./limits";

export { withinLimit, type Features, type Limits } from "./limits";
import { freeModeAiAllowance } from "./limits";

export type Entitlements = { planCode: string; limits: Limits; features: Features };

const ACTIVE_STATUSES = new Set(["active", "trialing", "past_due"]);

/**
 * Reads the user's plan from the database. Plan access is always decided
 * here on the server, never by hiding buttons in the UI.
 */
export async function getEntitlements(supabase: SupabaseClient, userId: string): Promise<Entitlements> {
  const base = await planEntitlements(supabase, userId);
  // Extra AI uses earned by inviting friends (10 each, up to 200).
  const { data } = await supabase.rpc("my_referral_stats");
  const bonus = Number((Array.isArray(data) ? data[0] : data)?.bonus_ai ?? 0);
  if (bonus > 0) base.limits = { ...base.limits, ai_generations_monthly: (base.limits.ai_generations_monthly ?? 0) + bonus };
  return base;
}

async function planEntitlements(supabase: SupabaseClient, userId: string): Promise<Entitlements> {
  // Free launch: while payments are switched off nobody can buy a plan, so
  // everyone gets every feature of the top plan, with a set number of AI uses.
  if (!billingConfigured()) {
    const { data: plans } = await supabase.from("subscription_plans").select("code, limits, features").in("code", ["free", "premium"]);
    const free = plans?.find((x) => x.code === "free");
    const top = plans?.find((x) => x.code === "premium") ?? free;
    const limits = { ...((top?.limits as Limits) ?? {}) };
    // AI uses a month while Worksphere is free (FREE_AI_MONTHLY to change it).
    // Kept modest because each use costs a little once the free AI tier runs out.
    const freeAi = (free?.limits as Limits | undefined)?.ai_generations_monthly ?? 0;
    limits.ai_generations_monthly = Math.max(freeAi, freeModeAiAllowance());
    return { planCode: "free", limits, features: (top?.features as Features) ?? {} };
  }
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("status, subscription_plans(code, limits, features)")
    .eq("user_id", userId)
    .maybeSingle();

  const raw = sub?.subscription_plans as unknown;
  const plan = (Array.isArray(raw) ? raw[0] : raw) as { code: string; limits: Limits; features: Features } | null | undefined;
  if (sub && plan && ACTIVE_STATUSES.has(sub.status)) {
    return { planCode: plan.code, limits: plan.limits ?? {}, features: plan.features ?? {} };
  }

  // No active subscription: fall back to the free plan's published limits.
  const { data: free } = await supabase.from("subscription_plans").select("code, limits, features").eq("code", "free").maybeSingle();
  return { planCode: "free", limits: (free?.limits as Limits) ?? {}, features: (free?.features as Features) ?? {} };
}


/**
 * Whether a user's plan includes a feature, for server jobs that run without
 * their session (alerts, Telegram). While payments are off everyone has the
 * top plan's features, so this is true for all.
 */
export async function userHasFeature(admin: SupabaseClient, userId: string, feature: string): Promise<boolean> {
  if (!billingConfigured()) return true;
  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, subscription_plans(features)")
    .eq("user_id", userId)
    .maybeSingle();
  const raw = sub?.subscription_plans as unknown;
  const plan = (Array.isArray(raw) ? raw[0] : raw) as { features: Features } | null | undefined;
  if (!sub || !plan || !ACTIVE_STATUSES.has(sub.status)) return false;
  return plan.features?.[feature] === true;
}
