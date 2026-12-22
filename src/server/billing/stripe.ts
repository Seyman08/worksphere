import "server-only";
import Stripe from "stripe";
import { PRICES, lookupKey, type Currency, type Interval, type PaidPlan } from "@/lib/pricing";

let client: Stripe | null = null;

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(key, { appInfo: { name: "Worksphere" } });
  return client;
}


const PLAN_NAMES: Record<PaidPlan, string> = { pro: "Worksphere Pro", premium: "Worksphere Premium" };
const priceCache = new Map<string, string>();

/**
 * The Stripe price for a plan in a currency, made the first time it's needed.
 * Products have fixed ids (worksphere_pro, worksphere_premium) so they're
 * never duplicated; prices are found again by their lookup key.
 */
export async function ensurePrice(plan: PaidPlan, interval: Interval, currency: Currency): Promise<string> {
  const amount = PRICES[currency][plan][interval];
  const key = lookupKey(plan, interval, currency, amount);
  const cached = priceCache.get(key);
  if (cached) return cached;
  const s = stripe();
  const found = await s.prices.list({ lookup_keys: [key], active: true, limit: 1 });
  let id = found.data[0]?.id;
  if (!id) {
    const productId = `worksphere_${plan}`;
    try {
      await s.products.retrieve(productId);
    } catch {
      await s.products.create({ id: productId, name: PLAN_NAMES[plan] }, { idempotencyKey: `product-${productId}` });
    }
    const price = await s.prices.create(
      { product: productId, currency, unit_amount: amount, recurring: { interval }, lookup_key: key, metadata: { plan, interval } },
      { idempotencyKey: `price-${key}` },
    );
    id = price.id;
  }
  priceCache.set(key, id);
  return id;
}
