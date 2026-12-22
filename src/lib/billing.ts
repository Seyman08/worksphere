/**
 * Pure billing helpers: which Stripe price is which plan, and how a Stripe
 * subscription maps onto our subscriptions row.
 */

import { parseLookupKey } from "@/lib/pricing";

export type PaidPlan = "pro" | "premium";
export type Interval = "month" | "year";

const ENV_KEYS: Record<`${PaidPlan}:${Interval}`, string> = {
  "pro:month": "STRIPE_PRICE_PRO_MONTHLY",
  "pro:year": "STRIPE_PRICE_PRO_ANNUAL",
  "premium:month": "STRIPE_PRICE_PREMIUM_MONTHLY",
  "premium:year": "STRIPE_PRICE_PREMIUM_ANNUAL",
};

export function priceIdFor(plan: PaidPlan, interval: Interval, env: Record<string, string | undefined> = process.env): string | null {
  return env[ENV_KEYS[`${plan}:${interval}`]]?.trim() || null;
}

export function planForPrice(priceId: string, env: Record<string, string | undefined> = process.env): { plan: PaidPlan; interval: Interval } | null {
  for (const [key, envName] of Object.entries(ENV_KEYS)) {
    if (env[envName]?.trim() === priceId) {
      const [plan, interval] = key.split(":") as [PaidPlan, Interval];
      return { plan, interval };
    }
  }
  return null;
}

/** Prices are made in Stripe automatically (see pricing.ts), so only the keys are needed. */
export function billingConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY?.trim() && env.STRIPE_WEBHOOK_SECRET?.trim());
}

type OurStatus = "active" | "trialing" | "past_due" | "canceled" | "incomplete" | "unpaid";
const STATUS: Record<string, OurStatus> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  unpaid: "unpaid",
  incomplete: "incomplete",
  incomplete_expired: "canceled",
  canceled: "canceled",
  paused: "canceled",
};

/** The parts of a Stripe subscription we read. */
export type StripeSubscriptionLike = {
  id: string;
  status: string;
  customer: string | { id: string };
  cancel_at_period_end: boolean;
  metadata: Record<string, string> | null;
  items: { data: { price: { id: string; lookup_key?: string | null; recurring?: { interval: string } | null }; current_period_start?: number; current_period_end?: number }[] };
};

export type SubscriptionRow = {
  plan: "free" | PaidPlan;
  status: OurStatus;
  billing_interval: Interval | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  provider: "stripe";
  provider_customer_id: string;
  provider_subscription_id: string | null;
};

/**
 * Ended or unrecognised subscriptions fall back to Free (keeping the Stripe
 * customer so they can resubscribe). Only listed prices can grant a paid plan.
 */
export function subscriptionToRow(sub: StripeSubscriptionLike, env: Record<string, string | undefined> = process.env): SubscriptionRow {
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const item = sub.items.data[0];
  // Our own local-currency prices are named by lookup key; older fixed prices come from env.
  const fromKey = parseLookupKey(item?.price.lookup_key);
  const mapped = item ? (fromKey ? { plan: fromKey.plan, interval: fromKey.interval } : planForPrice(item.price.id, env)) : null;
  const status = STATUS[sub.status] ?? "canceled";
  const ended = status === "canceled" || status === "incomplete" || !mapped;
  const iso = (s?: number) => (s ? new Date(s * 1000).toISOString() : null);
  if (ended) {
    return {
      plan: "free", status: "active", billing_interval: null, current_period_start: null, current_period_end: null,
      cancel_at_period_end: false, provider: "stripe", provider_customer_id: customer, provider_subscription_id: null,
    };
  }
  return {
    plan: mapped.plan,
    status,
    billing_interval: mapped.interval,
    current_period_start: iso(item?.current_period_start),
    current_period_end: iso(item?.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end,
    provider: "stripe",
    provider_customer_id: customer,
    provider_subscription_id: sub.id,
  };
}
