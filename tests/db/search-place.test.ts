import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";
import { extractPlace } from "@/lib/places";

let db: PGlite;
let me: string;

beforeAll(async () => {
  db = await createMigratedDb();
  me = await createAuthUser(db, "place@example.com");
  await db.query(`insert into public.opportunities (category, title, dedupe_key, status, country, city, location_text, liveness_result, liveness_checked_at) values
    ('employment', 'Frontend Developer', 'lagos-office', 'active', 'NG', 'Lagos', 'Lagos, Lagos, Nigeria', 'open', now()),
    ('employment', 'Frontend Developer (remote)', 'ng-remote', 'active', 'NG', null, 'Remote (Nigeria)', 'open', now()),
    ('employment', 'Frontend Developer', 'london', 'active', 'GB', 'London', 'London, UK', 'open', now()),
    ('employment', 'Accountant', 'lagos-acct', 'active', 'NG', 'Lagos', 'Ikeja, Lagos', 'open', now())`);
});
afterAll(async () => db?.close());

const search = (args: string) =>
  asUser(db, me, async () => (await db.query<{ r: { title: string; location_text: string } }>(`select r from public.search_opportunities(${args}) r`)).rows.map((x) => `${x.r.title} @ ${x.r.location_text}`).sort());

describe("search by place", () => {
  it("reads a town out of what someone typed", () => {
    expect(extractPlace("wordpress developer in Lagos")).toEqual({ rest: "wordpress developer", place: "Lagos", country: "NG" });
    expect(extractPlace("Port Harcourt jobs")).toEqual({ rest: "", place: "Port Harcourt", country: "NG" });
    expect(extractPlace("nurse manchester")).toEqual({ rest: "nurse", place: "Manchester", country: "GB" });
    expect(extractPlace("data analyst")).toEqual({ rest: "data analyst", place: null, country: null });
  });

  it("finds jobs located in the place, not remote ones or other cities", async () => {
    expect(await search(`p_query => 'frontend developer', p_place => 'Lagos', p_countries => array['NG']`)).toEqual(["Frontend Developer @ Lagos, Lagos, Nigeria"]);
    expect(await search(`p_place => 'Lagos', p_countries => array['NG']`)).toEqual(["Accountant @ Ikeja, Lagos", "Frontend Developer @ Lagos, Lagos, Nigeria"]);
  });

  it("still works without a place", async () => {
    expect((await search(`p_query => 'frontend developer'`)).length).toBe(3);
  });
});
