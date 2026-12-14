import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Features, Limits } from "./limits";

export { withinLimit, type Features, type Limits } from "./limits";

export type Entitlements = { planCode: string; limits: Limits; features: Features };

const ACTIVE_STATUSES = new Set(["active", "trialing", "past_due"]);

/**
 * Reads the user's plan from the database. Plan access is always decided
 * here on the server, never by hiding buttons in the UI.
 */
export async function getEntitlements(supabase: SupabaseClient, userId: string): Promise<Entitlements> {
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
