/**
 * Prices by place. People see (and pay) in their own currency: naira in
 * Nigeria, pounds in the UK, euros in euro countries, dollars elsewhere.
 * Amounts are set for what people can afford there, not just converted.
 *
 * To change a price, edit PRICES below. Amounts are in the smallest unit
 * (pence, kobo, cents): 900 = £9.00, 450000 = ₦4,500.
 */

export type Currency = "gbp" | "ngn" | "eur" | "usd";
export type PaidPlan = "pro" | "premium";
export type Interval = "month" | "year";

type PriceSet = Record<PaidPlan, Record<Interval, number>> & { job_post: number };

export const PRICES: Record<Currency, PriceSet> = {
  gbp: { pro: { month: 900, year: 9000 }, premium: { month: 1900, year: 19000 }, job_post: 2900 },
  ngn: { pro: { month: 450_000, year: 4_500_000 }, premium: { month: 950_000, year: 9_500_000 }, job_post: 1_500_000 },
  eur: { pro: { month: 1000, year: 10000 }, premium: { month: 2200, year: 22000 }, job_post: 3200 },
  usd: { pro: { month: 1100, year: 11000 }, premium: { month: 2400, year: 24000 }, job_post: 3500 },
};

const EURO_COUNTRIES = new Set(["AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES"]);

/** Which currency a country pays in. Unknown places pay in US dollars. */
export function currencyForCountry(country: string | null | undefined): Currency {
  const c = (country ?? "").trim().toUpperCase();
  if (c === "NG") return "ngn";
  if (c === "GB" || c === "UK" || c === "GG" || c === "JE" || c === "IM") return "gbp";
  if (EURO_COUNTRIES.has(c)) return "eur";
  return "usd";
}

/** £9, ₦4,500, €10, $11 (pennies only when there are some). */
export function formatPrice(minor: number, currency: Currency): string {
  const major = minor / 100;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency.toUpperCase(),
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function planPrice(plan: PaidPlan, interval: Interval, currency: Currency) {
  const amount = PRICES[currency][plan][interval];
  return { amount, currency, label: formatPrice(amount, currency) };
}

/** Yearly saving as a whole percentage, e.g. 17. */
export function yearlySaving(plan: PaidPlan, currency: Currency): number {
  const p = PRICES[currency][plan];
  return Math.round((1 - p.year / (p.month * 12)) * 100);
}

/**
 * Name of the Stripe price for a plan, interval, currency and amount, e.g.
 * "ws_pro_month_ngn_450000". Changing an amount makes a new Stripe price, so
 * people already subscribed keep what they signed up for.
 */
export function lookupKey(plan: PaidPlan, interval: Interval, currency: Currency, amount = PRICES[currency][plan][interval]) {
  return `ws_${plan}_${interval}_${currency}_${amount}`;
}

export function parseLookupKey(key: string | null | undefined): { plan: PaidPlan; interval: Interval; currency: Currency } | null {
  const m = /^ws_(pro|premium)_(month|year)_(gbp|ngn|eur|usd)_\d+$/.exec(key ?? "");
  return m ? { plan: m[1] as PaidPlan, interval: m[2] as Interval, currency: m[3] as Currency } : null;
}
