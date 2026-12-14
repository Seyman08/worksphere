import { afterEach, describe, expect, it } from "vitest";
import { ADAPTERS, missingEnv } from "@/server/ingestion/adapters";
import { parseSalaryText } from "@/server/ingestion/adapters-boards";
import { toIngestItem } from "@/server/ingestion/transform";
import * as fx from "../fixtures/sources";

const noLog = () => {};
afterEach(() => {
  delete process.env.REED_API_KEY;
  delete process.env.ADZUNA_APP_ID;
  delete process.env.ADZUNA_APP_KEY;
  delete process.env.JOOBLE_API_KEY;
});

describe("job board adapters", () => {
  it("Remotive: reads jobs, links back to Remotive, skips bad URLs", async () => {
    const out = await ADAPTERS.remotive!.fetchListings({}, async () => fx.remotiveResponse, noLog);
    expect(out).toHaveLength(1);
    const item = toIngestItem(out[0]!)!;
    expect(item.opportunity).toMatchObject({ title: "WordPress Developer", arrangement: "remote", apply_url: expect.stringContaining("remotive.com") });
    expect(item.skills).toEqual(expect.arrayContaining(["WordPress development", "PHP", "WooCommerce"]));
  });

  it("Arbeitnow UK: follows pagination but never leaves its own site", async () => {
    const calls: string[] = [];
    const out = await ADAPTERS.arbeitnow_uk!.fetchListings({}, async (u) => (calls.push(u), fx.arbeitnowPages[u]), noLog);
    expect(out.map((l) => l.title)).toEqual(["Barista", "WordPress Developer"]);
    expect(calls.some((c) => c.includes("evil"))).toBe(false);
    expect(toIngestItem(out[0]!)!.opportunity).toMatchObject({ country: "GB", arrangement: "on_site" });
  });

  it("Reed: sends the key as Basic auth and reads UK dates and salaries", async () => {
    process.env.REED_API_KEY = "test-key";
    let auth = "";
    const out = await ADAPTERS.reed!.fetchListings({ queries: ["WordPress"] }, async (_u, init) => ((auth = init?.headers?.Authorization ?? ""), fx.reedResponse), noLog);
    expect(auth).toBe(`Basic ${Buffer.from("test-key:").toString("base64")}`);
    const item = toIngestItem(out[0]!)!;
    expect(item.opportunity).toMatchObject({ country: "GB", city: "Salford", published_at: "2026-12-10T00:00:00.000Z", expires_at: "2027-01-25T00:00:00.000Z" });
    expect(item.employment).toMatchObject({ salary_min: 30000, salary_max: 38000, salary_currency: "GBP", salary_period: "year" });
  });

  it("Adzuna: ignores predicted (made-up) salaries", async () => {
    process.env.ADZUNA_APP_ID = "id";
    process.env.ADZUNA_APP_KEY = "key";
    const out = await ADAPTERS.adzuna!.fetchListings({ queries: ["WordPress"], locations: ["gb"] }, async () => fx.adzunaResponse, noLog);
    expect(out[0]!.salary).toBeNull();
    expect(toIngestItem(out[0]!)!.opportunity).toMatchObject({ country: "GB", city: "Leeds" });
  });

  it("Jooble: posts the search, reads Naira salaries and Nigerian locations", async () => {
    process.env.JOOBLE_API_KEY = "abc";
    let body: unknown;
    const out = await ADAPTERS.jooble!.fetchListings({ queries: ["WordPress"], locations: ["Nigeria"] }, async (_u, init) => ((body = init?.body), fx.joobleResponse), noLog);
    expect(body).toEqual({ keywords: "WordPress", location: "Nigeria", page: 1 });
    const item = toIngestItem(out[0]!)!;
    expect(item.opportunity.country).toBe("NG");
    expect(item.employment).toMatchObject({ salary_min: 300000, salary_max: 450000, salary_currency: "NGN", salary_period: "month" });
  });

  it("reports which API keys are missing", () => {
    expect(missingEnv("reed")).toEqual(["REED_API_KEY"]);
    expect(missingEnv("adzuna")).toEqual(["ADZUNA_APP_ID", "ADZUNA_APP_KEY"]);
    expect(missingEnv("remotive")).toEqual([]);
  });

  it("parses salary text only when the currency is clear", () => {
    expect(parseSalaryText("£30,000 - £40,000 a year")).toEqual({ min: 30000, max: 40000, currency: "GBP", period: "year" });
    expect(parseSalaryText("$45k per year")).toMatchObject({ min: 45000, currency: "USD" });
    expect(parseSalaryText("Competitive")).toBeNull();
    expect(parseSalaryText("30000 - 40000")).toBeNull();
  });
});
