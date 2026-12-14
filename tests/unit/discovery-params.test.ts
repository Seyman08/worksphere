import { describe, expect, it } from "vitest";
import { MATCH_POOL, PAGE_SIZE, parseDiscoverParams, toQueryString, toSearchArgs } from "@/lib/discovery-params";
import { formatPay, freshness, relativeDate } from "@/lib/format";

describe("discover URL params", () => {
  it("drops invalid values instead of failing", () => {
    const p = parseDiscoverParams({ type: ["freelance", "pirate"], work: "moon", country: "Nigeria", page: "-3", minSalary: "abc", sort: "random", posted: "999" });
    expect(p).toMatchObject({ type: ["freelance"], work: [], country: null, page: 1, minSalary: null, sort: null, posted: null });
  });

  it("only applies a salary filter when a currency is given", () => {
    expect(toSearchArgs(parseDiscoverParams({ minSalary: "50000" })).p_min_salary).toBeNull();
    expect(toSearchArgs(parseDiscoverParams({ minSalary: "50000", currency: "gbp" }))).toMatchObject({ p_min_salary: 50000, p_salary_currency: "GBP" });
  });

  it("defaults to match sorting without a query, relevance with one", () => {
    expect(toSearchArgs(parseDiscoverParams({}))).toMatchObject({ p_sort: "newest", p_limit: MATCH_POOL, p_offset: 0 });
    expect(toSearchArgs(parseDiscoverParams({ q: "react", page: "3" }))).toMatchObject({ p_sort: "relevance", p_limit: PAGE_SIZE, p_offset: 2 * PAGE_SIZE });
  });

  it("round-trips through the query string", () => {
    const p = parseDiscoverParams({ q: "designer", type: ["freelance", "contract"], sponsorship: "1", page: "2" });
    const qs = toQueryString(p, { page: 3 });
    const raw: Record<string, string | string[]> = {};
    for (const [k, v] of new URLSearchParams(qs)) {
      const prev = raw[k];
      raw[k] = prev === undefined ? v : [...(Array.isArray(prev) ? prev : [prev]), v];
    }
    expect(parseDiscoverParams(raw)).toMatchObject({
      q: "designer", type: ["freelance", "contract"], sponsorship: true, page: 3,
    });
  });
});

describe("formatting", () => {
  it("formats pay ranges and admits when pay is missing", () => {
    expect(formatPay(50000, 70000, "GBP", "year")).toBe("£50,000–£70,000/yr");
    expect(formatPay(null, 45, "USD", "hour")).toBe("Up to US$45/hr");
    expect(formatPay(null, null, "GBP", "year")).toBeNull();
    expect(formatPay(100, 200, null, "year")).toBeNull();
  });

  it("describes dates and freshness", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(relativeDate("2026-12-14T08:00:00Z", now)).toBe("Today");
    expect(relativeDate("2026-12-11T08:00:00Z", now)).toBe("3 days ago");
    expect(freshness("2026-12-13T12:00:00Z", "2026-12-13T12:00:00Z", now).tone).toBe("new");
    expect(freshness("2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z", now).tone).toBe("stale");
    expect(freshness(null, "2026-12-14T00:00:00Z", now).tone).toBe("new");
  });
});
