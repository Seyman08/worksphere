import { describe, expect, it } from "vitest";
import { plausiblePeriod } from "@/server/ingestion/normalise";

const pay = (min: number | null, max: number | null, currency = "USD", period: "year" | "hour" | "month" | null = "year") => ({ min, max, currency, period });

describe("fixing pay periods sources get wrong", () => {
  it("turns a tiny 'yearly' figure into hourly (US$70–120 isn't a salary)", () => {
    expect(plausiblePeriod(pay(70, 120), "Actuarial Analyst")).toBe("hour");
    expect(plausiblePeriod(pay(800, 1200), "Contract designer")).toBe("day");
  });

  it("believes the listing's own pay wording when the figure fits", () => {
    expect(plausiblePeriod(pay(40, 60), "Paid $50 per hour")).toBe("hour");
    expect(plausiblePeriod(pay(3000, 4000), "Monthly salary of $3,000–4,000")).toBe("month");
    expect(plausiblePeriod(pay(300000, 450000, "NGN"), "₦300,000 per month")).toBe("month");
  });

  it("leaves real yearly salaries alone, even with everyday phrases about time", () => {
    expect(plausiblePeriod(pay(90000, 120000), "Work 8 hours per day. Start within a month.")).toBe("year");
    expect(plausiblePeriod(pay(55000, 70000, "GBP"), "Hybrid, 3 days per week in office")).toBe("year");
  });

  it("keeps a period the source gave that isn't 'year'", () => {
    expect(plausiblePeriod(pay(20, 30, "USD", "hour"), "")).toBe("hour");
    expect(plausiblePeriod(null, "")).toBeNull();
  });
});
