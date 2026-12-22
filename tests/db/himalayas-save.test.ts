import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADAPTERS } from "@/server/ingestion/adapters";
import { toIngestItem } from "@/server/ingestion/transform";
import type { IngestItem } from "@/server/ingestion/types";
import { createMigratedDb } from "./harness";

let db: PGlite;
let himalayasId = "";

const job = (over: Record<string, unknown> = {}) => ({
  title: "Senior Manager, Financial Planning & Analysis",
  excerpt: "Lead FP&A",
  companyName: "HealthX Partners",
  companySlug: "healthx",
  companyLogo: null,
  employmentType: "Full Time",
  minSalary: null,
  maxSalary: null,
  salaryPeriod: null,
  seniority: ["Senior"],
  currency: null,
  locationRestrictions: ["Nigeria", "Kenya", "Ghana", "Algeria", "Angola"],
  timezoneRestrictions: [1, 2],
  categories: ["Finance"],
  parentCategories: ["Finance"],
  description: "<p>Plan the money.</p>",
  pubDate: Math.floor(Date.now() / 1000) - 3600,
  expiryDate: Math.floor(Date.now() / 1000) + 86400 * 30,
  applicationLink: "https://himalayas.app/companies/healthx/jobs/fpa",
  guid: "https://himalayas.app/companies/healthx/jobs/fpa",
  ...over,
});

beforeAll(async () => {
  db = await createMigratedDb();
  const r = await db.query<{ id: string }>(`select id from public.opportunity_sources where key = 'himalayas'`);
  himalayasId = r.rows[0]!.id;
});
afterAll(async () => db?.close());

describe("saving Himalayas jobs", () => {
  it("saves a remote job open to several African countries", async () => {
    const fetchJson = async (url: string) => (url.includes("country=NG") && url.includes("page=1") ? { jobs: [job(), job({ guid: "g2", applicationLink: "https://himalayas.app/x/2", locationRestrictions: ["Nigeria"], title: "Yoruba Language Project Contributor" })] } : { jobs: [] });
    const listings = await ADAPTERS.himalayas!.fetchListings({}, fetchJson, () => {});
    const items = listings.map(toIngestItem).filter((i): i is IngestItem => i !== null);
    expect(items).toHaveLength(2);
    const r = await db.query<{ result: Record<string, number> }>(`select public.ingest_batch($1, $2::jsonb) as result`, [himalayasId, JSON.stringify(items)]);
    expect(r.rows[0]!.result).toMatchObject({ created: 2 });
    const o = await db.query<{ country: string; location_text: string; open: boolean }>(
      `select country, location_text, open_proof_until > now() as open from public.opportunities order by title`,
    );
    expect(o.rows.map((x) => x.country)).toEqual(["NG", "NG"]);
    expect(o.rows.every((x) => x.open)).toBe(true);
  });
});
