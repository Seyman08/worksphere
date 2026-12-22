import { describe, expect, it } from "vitest";
import { subscriptionToRow } from "@/lib/billing";
import { currencyForCountry, formatPrice, lookupKey, parseLookupKey, planPrice, yearlySaving } from "@/lib/pricing";

describe("prices by country", () => {
  it("uses naira in Nigeria, pounds in the UK, euros in euro countries, dollars elsewhere", () => {
    expect(currencyForCountry("NG")).toBe("ngn");
    expect(currencyForCountry("gb")).toBe("gbp");
    expect(currencyForCountry("DE")).toBe("eur");
    expect(currencyForCountry("US")).toBe("usd");
    expect(currencyForCountry("GH")).toBe("usd");
    expect(currencyForCountry(null)).toBe("usd");
  });

  it("shows prices the way people expect", () => {
    expect(planPrice("pro", "month", "ngn").label).toBe("₦4,500");
    expect(planPrice("pro", "month", "gbp").label).toBe("£9");
    expect(formatPrice(4950, "eur")).toBe("€49.50");
    expect(yearlySaving("pro", "gbp")).toBe(17);
  });

  it("names Stripe prices so a subscription maps back to its plan", () => {
    const key = lookupKey("premium", "year", "ngn");
    expect(key).toBe("ws_premium_year_ngn_9500000");
    expect(parseLookupKey(key)).toEqual({ plan: "premium", interval: "year", currency: "ngn" });
    expect(parseLookupKey("something_else")).toBeNull();
    const row = subscriptionToRow(
      { id: "sub_1", status: "active", customer: "cus_1", cancel_at_period_end: false, metadata: null, items: { data: [{ price: { id: "price_x", lookup_key: key } }] } },
      {},
    );
    expect(row).toMatchObject({ plan: "premium", billing_interval: "year", status: "active" });
  });
});
