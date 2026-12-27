import { describe, expect, it } from "vitest";
import { ADAPTERS } from "@/server/ingestion/adapters";
import { toIngestItem } from "@/server/ingestion/transform";
import { setWorkableGap } from "@/server/ingestion/adapters-more";

setWorkableGap(0);

const noLog = () => {};
const now = Math.floor(Date.now() / 1000);
const hJob = (guid: string, title: string, extra: Record<string, unknown> = {}) => ({
  guid, title, companyName: "Acme", applicationLink: `https://himalayas.app/companies/acme/jobs/${guid}`, pubDate: now - 3600,
  expiryDate: now + 86400 * 20, locationRestrictions: [{ alpha2: "GB", name: "United Kingdom" }], minSalary: 50000, maxSalary: 70000,
  currency: "GBP", description: "<p>Build React front ends.</p>", employmentType: "Full Time", categories: ["Frontend"], ...extra,
});

describe("Himalayas", () => {
  it("reads the newest jobs and each search word, applying through Himalayas, and drops expired ones", async () => {
    const calls: string[] = [];
    const out = await ADAPTERS.himalayas!.fetchListings({ queries: ["front end developer"] }, async (u) => {
      calls.push(u);
      if (u.includes("country=NG")) return { jobs: [hJob("ng1", "Customer Support (Nigeria)")] };
      if (u.includes("country=")) return { jobs: [] };
      if (u.includes("/search")) return { jobs: [hJob("b", "Frontend Engineer"), hJob("a", "Senior Front End Developer")] };
      return u.includes("offset=0") ? { jobs: [hJob("a", "Senior Front End Developer"), hJob("x", "Old", { expiryDate: now - 10 })] } : { jobs: [] };
    }, noLog);
    expect(calls.some((c) => c.includes("q=front%20end%20developer"))).toBe(true);
    expect(out.map((j) => j.title).sort()).toEqual(["Customer Support (Nigeria)", "Frontend Engineer", "Senior Front End Developer", "Senior Front End Developer"]);
    expect(calls.some((c) => c.includes("country=NG"))).toBe(true);
    expect(calls.some((c) => c.includes("country=KE"))).toBe(true);
    const item = toIngestItem(out[0]!)!;
    expect(item.opportunity).toMatchObject({ arrangement: "remote", apply_url: expect.stringContaining("himalayas.app") });
  });
  it("a single person's search skips the full browse", async () => {
    const calls: string[] = [];
    await ADAPTERS.himalayas!.fetchListings({ queries: ["x"], searchOnly: true }, async (u) => (calls.push(u), { jobs: [] }), noLog);
    expect(calls.every((c) => c.includes("/search"))).toBe(true);
  });
});

describe("Workable", () => {
  it("loads each company's board, several at once, and skips broken ones", async () => {
    const out = await ADAPTERS.workable!.fetchListings({ accounts: ["acme", { id: "beta" }, "bad id!"] }, async (u) => {
      if (u.includes("/acme")) return { name: "Acme Ltd", jobs: [{ title: "WordPress Developer", shortcode: "AB12", url: "https://apply.workable.com/acme/j/AB12/", city: "London", country: "United Kingdom", telecommuting: false, published_on: "2026-12-20", description: "<p>WP</p>", locations: [{ countryCode: "GB", city: "London" }] }] };
      throw new Error("HTTP 404");
    }, noLog);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ externalId: "acme:AB12", organisationName: "Acme Ltd", countryHint: "GB" });
  });
});

describe("countries for remote and US jobs", async () => {
  const { himalayasCountry } = await import("@/server/ingestion/adapters-more");
  const { detectCountry } = await import("@/server/ingestion/normalise");
  it("files remote jobs open to several countries under the African one", () => {
    expect(himalayasCountry([{ alpha2: "GB" }])).toBe("GB");
    expect(himalayasCountry([{ alpha2: "KE" }, { alpha2: "NG" }, { alpha2: "GH" }])).toBe("NG");
    expect(himalayasCountry([{ alpha2: "US" }, { alpha2: "CA" }])).toBeNull();
  });
  it("reads US state codes before British city names", () => {
    expect(detectCountry("Manchester, PA")).toBe("US");
    expect(detectCountry("Cambridge, MA 02139")).toBe("US");
    expect(detectCountry("Manchester, UK")).toBe("GB");
    expect(detectCountry("Manchester")).toBe("GB");
    expect(detectCountry("Lagos, Nigeria")).toBe("NG");
  });
});

describe("Himalayas plain-name country lists", async () => {
  const { himalayasCountry, himalayasPlace } = await import("@/server/ingestion/adapters-more");
  it("reads country names, not just codes", () => {
    expect(himalayasCountry(["Nigeria"])).toBe("NG");
    expect(himalayasCountry(["Ghana", "Kenya", "Nigeria", "United Kingdom"])).toBe("NG");
    expect(himalayasCountry(["Germany", "Poland"])).toBeNull();
    expect(himalayasPlace(["Nigeria"])).toBe("Remote (Nigeria)");
    expect(himalayasPlace([])).toBe("Remote (worldwide)");
    const many = ["Afghanistan", "Albania", "Ghana", "Nigeria", "Kenya", "Spain"];
    expect(himalayasPlace(many)).toBe("Remote (6 countries, including Nigeria and Kenya)");
  });
});

describe("Workable: gentle with requests", () => {
  it("asks one account at a time, boards that worked last time first", async () => {
    const order: string[] = [];
    let inFlight = 0;
    let most = 0;
    await ADAPTERS.workable!.fetchListings(
      { accounts: ["oftenfails", "renmoney", "kuda"], boardFails: { oftenfails: 5 } },
      async (u) => {
        inFlight++;
        most = Math.max(most, inFlight);
        order.push(u.split("/accounts/")[1]!.split("?")[0]!);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return { name: "X", jobs: [] };
      },
      noLog,
    );
    expect(most).toBe(1);
    expect(order).toEqual(["renmoney", "kuda", "oftenfails"]);
  });
});
