import { afterEach, describe, expect, it } from "vitest";
import { ADAPTERS } from "@/server/ingestion/adapters";
import { parsePersonio } from "@/server/ingestion/adapters-ats";
import { toIngestItem } from "@/server/ingestion/transform";

const noLog = () => {};
afterEach(() => {
  delete process.env.USAJOBS_API_KEY;
  delete process.env.USAJOBS_EMAIL;
});

describe("Recruitee", () => {
  it("reads published offers and skips broken boards", async () => {
    const out = await ADAPTERS.recruitee!.fetchListings({ companies: ["acme", "bad"] }, async (u) => {
      if (u.includes("acme")) return { offers: [{ id: 7, title: "Data Annotator", careers_url: "https://acme.recruitee.com/o/data-annotator", careers_apply_url: "https://acme.recruitee.com/o/data-annotator/c/new", remote: true, country_code: "GB", company_name: "Acme", published_at: "2026-12-20 10:00:00 UTC", status: "published", description: "<p>Label data</p>" }, { id: 8, title: "Old", careers_url: "https://acme.recruitee.com/o/old", status: "closed" }] };
      throw new Error("HTTP 404");
    }, noLog);
    expect(out.map((o) => o.title)).toEqual(["Data Annotator"]);
    expect(toIngestItem(out[0]!)!.opportunity).toMatchObject({ arrangement: "remote", country: "GB" });
  });
});

describe("Personio", () => {
  const xml = `<?xml version="1.0"?><workzag-jobs><position><id>2731150</id><subcompany>KoRo GmbH</subcompany><office>Berlin</office><department>Marketing</department><name>Senior Brand Manager &amp; Lead</name><employmentType>permanent</employmentType><schedule>full-time</schedule><seniority>experienced</seniority><createdAt>2026-12-19T09:00:00+00:00</createdAt><jobDescriptions><jobDescription><name>Your tasks</name><value><![CDATA[<p>Run campaigns</p>]]></value></jobDescription></jobDescriptions></position><position><id>x</id><name>bad</name></position></workzag-jobs>`;
  it("reads each position from the XML feed", () => {
    const out = parsePersonio(xml, "koro");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ externalId: "koro:2731150", title: "Senior Brand Manager & Lead", organisationName: "KoRo GmbH", locationText: "Berlin", originalUrl: "https://koro.jobs.personio.de/job/2731150" });
    expect(out[0]!.descriptionHtml).toContain("Run campaigns");
  });
  it("asks for the feed as text", async () => {
    let asText = false;
    const out = await ADAPTERS.personio!.fetchListings({ companies: ["koro"] }, async (_u, init) => ((asText = Boolean(init?.text)), xml), noLog);
    expect(asText).toBe(true);
    expect(out).toHaveLength(1);
  });
});

describe("Breezy HR", () => {
  it("reads the public JSON feed", async () => {
    const out = await ADAPTERS.breezy!.fetchListings({ companies: ["rhynocare"] }, async () => [{ id: "5a3b663b95ce", friendly_id: "5a3b663b95ce-cook", name: "Cook", url: "https://rhynocare.breezy.hr/p/5a3b663b95ce-cook", published_date: "2026-12-01T00:00:00.000Z", type: { name: "Full-Time" }, location: { city: "Austin", country: { name: "United States", id: "US" }, is_remote: false, name: "Austin, TX" } }], noLog);
    expect(out[0]).toMatchObject({ title: "Cook", city: "Austin", countryHint: "US", remote: false });
  });
});

describe("USAJOBS", () => {
  it("needs its key and email, then reads announcements with pay and closing date", async () => {
    expect(ADAPTERS.usajobs!.requiredEnv).toEqual(["USAJOBS_API_KEY", "USAJOBS_EMAIL"]);
    process.env.USAJOBS_API_KEY = "k";
    process.env.USAJOBS_EMAIL = "me@example.com";
    let headers: Record<string, string> = {};
    const out = await ADAPTERS.usajobs!.fetchListings({}, async (_u, init) => {
      headers = init?.headers ?? {};
      return { SearchResult: { SearchResultItems: [{ MatchedObjectId: "123", MatchedObjectDescriptor: { PositionTitle: "Correctional Officer", PositionURI: "https://www.usajobs.gov/job/123", ApplyURI: ["https://www.usajobs.gov/job/123/apply"], PositionLocationDisplay: "Atlanta, Georgia", OrganizationName: "Federal Bureau of Prisons", PositionRemuneration: [{ MinimumRange: "45000", MaximumRange: "60000", RateIntervalCode: "PA" }], PublicationStartDate: "2026-12-20", ApplicationCloseDate: "2027-01-10", UserArea: { Details: { JobSummary: "Supervise inmates" } } } }] } };
    }, noLog);
    expect(headers).toMatchObject({ "Authorization-Key": "k", "User-Agent": "me@example.com" });
    expect(out[0]).toMatchObject({ title: "Correctional Officer", countryHint: "US", salary: { min: 45000, max: 60000, currency: "USD", period: "year" } });
    expect(out[0]!.expiresAt).toContain("2027-01-10");
  });
});

import { pruneBoards } from "@/server/ingestion/discover-boards";
import { joobleLocations } from "@/server/ingestion/adapters-boards";
describe("keeping company board lists clean", () => {
  it("drops a board after about a week of failing, and forgets failures once it works", () => {
    let cfg: Record<string, unknown> = { boards: [{ id: "good" }, { id: "gone" }, { id: "a" }, { id: "b" }, { id: "c" }] };
    for (let i = 0; i < 13; i++) cfg = pruneBoards("greenhouse", cfg, ["gone"])!;
    expect((cfg.boards as { id: string }[]).map((b) => b.id)).toContain("gone");
    cfg = pruneBoards("greenhouse", cfg, ["gone"])!;
    expect((cfg.boards as { id: string }[]).map((b) => b.id)).not.toContain("gone");
    expect(cfg.boardFails).toEqual({});
  });
  it("doesn't count an outage where nearly every board failed", () => {
    expect(pruneBoards("greenhouse", { boards: ["a", "b", "c", "d", "e"] }, ["a", "b", "c", "d", "e"])).toBeNull();
  });
});
describe("Jooble places", () => {
  it("always searches Nigeria, the UK and remote, plus two African cities that change each run", () => {
    const a = joobleLocations(new Date("2026-12-22T06:00:00Z"));
    const b = joobleLocations(new Date("2026-12-22T18:00:00Z"));
    expect(a.slice(0, 3)).toEqual(["Nigeria", "United Kingdom", "Remote"]);
    expect(a).toHaveLength(5);
    expect(a.slice(3)).not.toEqual(b.slice(3));
  });
});

describe("run time limit", async () => {
  const { createFetchJson, OUT_OF_TIME } = await import("@/server/ingestion/http");
  it("stops fetching once the run's time is used up", async () => {
    const fetchJson = createFetchJson({ deadline: Date.now() - 1 });
    await expect(fetchJson("https://example.com/x")).rejects.toThrow(OUT_OF_TIME);
  });
});
