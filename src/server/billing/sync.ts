import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { subscriptionToRow, type StripeSubscriptionLike } from "@/lib/billing";

/**
 * Writes a Stripe subscription's current state to our subscriptions table.
 * Always called with the subscription freshly retrieved from Stripe, so
 * out-of-order webhooks can't leave a stale plan behind.
 */
export async function applyStripeSubscription(admin: SupabaseClient, sub: StripeSubscriptionLike): Promise<{ userId: string | null; plan: string }> {
  const row = subscriptionToRow(sub);
  let userId = sub.metadata?.user_id ?? null;
  if (!userId) {
    const { data } = await admin.from("subscriptions").select("user_id").eq("provider_customer_id", row.provider_customer_id).maybeSingle();
    userId = (data?.user_id as string) ?? null;
  }
  if (!userId) {
    console.error("[billing] no user for customer", row.provider_customer_id);
    return { userId: null, plan: row.plan };
  }

  // A newer subscription for the same user wins: don't let an old one's
  // cancellation drop someone who has since resubscribed back to Free.
  const { data: current } = await admin.from("subscriptions").select("provider_subscription_id").eq("user_id", userId).maybeSingle();
  if (row.plan === "free" && current?.provider_subscription_id && current.provider_subscription_id !== sub.id) {
    return { userId, plan: "unchanged" };
  }

  const { data: plan } = await admin.from("subscription_plans").select("id").eq("code", row.plan).single();
  const { plan: _code, ...fields } = row;
  void _code;
  const { error } = await admin.from("subscriptions").upsert({ user_id: userId, plan_id: plan!.id, ...fields }, { onConflict: "user_id" });
  if (error) throw new Error(`subscriptions upsert: ${error.message}`);
  await admin.from("audit_logs").insert({ actor_id: null, action: "billing.subscription_synced", entity_type: "user", entity_id: userId, metadata: { plan: row.plan, status: row.status, stripe_subscription: sub.id } });
  return { userId, plan: row.plan };
}
