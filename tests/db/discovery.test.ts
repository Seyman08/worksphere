import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADAPTERS } from "@/server/ingestion/adapters";
import { toIngestItem } from "@/server/ingestion/transform";
import type { IngestItem } from "@/server/ingestion/types";
import * as fx from "../fixtures/sources";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;
const sourceId: Record<string, string> = {};
const noLog = () => {};

async function items(key: "remoteok" | "jobicy", data: unknown): Promise<IngestItem[]> {
  const fetchJson = async (url: string) => (key === "jobicy" ? (url.includes("cursor") ? fx.jobicyPages[1] : fx.jobicyPages[0]) : data);
  const listings = await ADAPTERS[key]!.fetchListings({}, fetchJson, noLog);
  return listings.map(toIngestItem).filter((i): i is IngestItem => i !== null);
}

async function ingest(key: string, batch: IngestItem[]) {
  const r = await db.query<{ result: Record<string, number> }>(`select public.ingest_batch($1, $2::jsonb) as result`, [sourceId[key], JSON.stringify(batch)]);
  return r.rows[0]!.result;
}

async function search(args: string, params: unknown[] = []) {
  // These tests are about filters, so every listing counts as checked open.
  await db.query(`update public.opportunities set liveness_result = 'open', liveness_checked_at = now() where liveness_result is distinct from 'open'`);
  return asUser(db, user, async () => {
    const r = await db.query<{ row: Record<string, unknown> }>(`select s as row from public.search_opportunities(${args}) s`, params);
    return r.rows.map((x) => x.row);
  });
}

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "seeker@example.com");
  other = await createAuthUser(db, "other@example.com");
  const r = await db.query<{ key: string; id: string }>(`select key, id from public.opportunity_sources`);
  for (const row of r.rows) sourceId[row.key] = row.id;
});
afterAll(async () => db?.close());

describe("sources", () => {
  it("registers every source with a compliance record", async () => {
    const r = await db.query<{ key: string; status: string; reviewed: string | null }>(
      `select s.key, s.status, p.last_reviewed_at::text as reviewed from public.opportunity_sources s left join public.source_permissions p on p.source_id = s.id order by s.key`,
    );
    expect(r.rows.every((x) => x.reviewed)).toBe(true);
    const status = Object.fromEntries(r.rows.map((x) => [x.key, x.status]));
    expect(status).toMatchObject({
      remoteok: "active", jobicy: "active", greenhouse: "active", lever: "active", ashby: "active", smartrecruiters: "active",
      remotive: "active", arbeitnow: "active", arbeitnow_uk: "active", reed: "active", adzuna: "active", jooble: "active",
    });
  });
});

describe("ingest_batch", () => {
  it("creates listings with details and skills, without keeping the source's whole reply", async () => {
    const counts = await ingest("remoteok", await items("remoteok", fx.remoteOkResponse));
    expect(counts).toEqual({ created: 2, updated: 0, unchanged: 0, duplicates: 0 });
    const r = await db.query<{ title: string; salary_max: string; skills: number; raw: number }>(
      `select o.title, e.salary_max::text, (select count(*)::int from public.opportunity_skills s where s.opportunity_id = o.id) as skills,
              (select count(*)::int from public.opportunity_source_records r where r.opportunity_id = o.id and r.raw_payload = '{}'::jsonb) as raw
       from public.opportunities o join public.employment_details e on e.opportunity_id = o.id where o.title = 'Senior React Developer'`,
    );
    expect(r.rows[0]).toMatchObject({ salary_max: "120000.00", raw: 1 });
    expect(r.rows[0]!.skills).toBeGreaterThanOrEqual(3);
  });

  it("is idempotent: running the same batch again creates nothing", async () => {
    const counts = await ingest("remoteok", await items("remoteok", fx.remoteOkResponse));
    expect(counts).toEqual({ created: 0, updated: 0, unchanged: 2, duplicates: 0 });
    const r = await db.query<{ n: number }>(`select count(*)::int as n from public.opportunities`);
    expect(r.rows[0]!.n).toBe(2);
  });

  it("links the same job from another source instead of duplicating it", async () => {
    const counts = await ingest("jobicy", await items("jobicy", null));
    expect(counts).toMatchObject({ created: 1, duplicates: 1 });
    const r = await db.query<{ sources: number }>(
      `select count(*)::int as sources from public.opportunity_source_records r join public.opportunities o on o.id = r.opportunity_id where o.title = 'Senior React Developer'`,
    );
    expect(r.rows[0]!.sources).toBe(2);
  });

  it("updates a listing when its content changes", async () => {
    const changed = structuredClone(fx.remoteOkResponse);
    (changed[1] as { salary_max: number }).salary_max = 130000;
    const counts = await ingest("remoteok", await items("remoteok", changed));
    expect(counts).toMatchObject({ updated: 1, unchanged: 1 });
    const r = await db.query<{ v: string }>(`select e.salary_max::text as v from public.employment_details e join public.opportunities o on o.id = e.opportunity_id where o.title = 'Senior React Developer'`);
    expect(r.rows[0]!.v).toBe("130000.00");
  });

  it("cannot be called by signed-in users", async () => {
    await expect(asUser(db, user, () => db.query(`select public.ingest_batch($1, '[]'::jsonb)`, [sourceId.remoteok]))).rejects.toThrow(/permission denied/);
  });
});

describe("expiry", () => {
  it("keeps a job live while another source still lists it, then expires it", async () => {
    // Remote OK stops listing everything; treat it as a complete feed for this test.
    let r = await db.query<{ n: number }>(`select public.expire_stale_opportunities($1, now() + interval '1 second', true, 0) as n`, [sourceId.remoteok]);
    expect(r.rows[0]!.n).toBe(1); // support job only listed on Remote OK
    const live = await db.query<{ status: string }>(`select status from public.opportunities where title = 'Senior React Developer'`);
    expect(live.rows[0]!.status).toBe("active"); // still on Jobicy

    r = await db.query<{ n: number }>(`select public.expire_stale_opportunities($1, now() + interval '1 second', true, 0) as n`, [sourceId.jobicy]);
    const gone = await db.query<{ status: string }>(`select status from public.opportunities where title = 'Senior React Developer'`);
    expect(gone.rows[0]!.status).toBe("expired");
  });

  it("reactivates a listing that reappears", async () => {
    await ingest("jobicy", await items("jobicy", null));
    const r = await db.query<{ status: string }>(`select status from public.opportunities where title = 'Senior React Developer'`);
    expect(r.rows[0]!.status).toBe("active");
  });
});

describe("expiry skips boards that failed to load", () => {
  it("leaves a failed board's jobs alone while expiring others", async () => {
    const mk = (id: string, title: string) => ({
      external_id: id, external_url: "https://x.example/" + id, content_hash: id, raw: {}, skills: [],
      employment: null, contract: null, internship: null, freelance: null,
      opportunity: { category: "employment", title, description: null, organisation_name: id.split(":")[0], country: null, city: null, location_text: null,
        arrangement: "remote", industry: null, original_url: "https://x.example/" + id, apply_url: "https://x.example/" + id,
        published_at: null, deadline_at: null, expires_at: null, dedupe_key: "k-" + id },
    });
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [sourceId.greenhouse, JSON.stringify([mk("good:1", "Good board job"), mk("broken:1", "Broken board job")])]);
    await db.query(`select public.expire_stale_opportunities($1, now() + interval '1 second', true, 0, '{broken:}')`, [sourceId.greenhouse]);
    const r = await db.query<{ title: string; status: string }>(`select title, status from public.opportunities where title like '% board job' order by title`);
    expect(r.rows).toEqual([{ title: "Broken board job", status: "active" }, { title: "Good board job", status: "expired" }]);
  });
});

describe("search_opportunities", () => {
  it("finds listings by keyword and hides expired ones", async () => {
    const rows = await search(`p_query => 'react'`);
    expect(rows.map((x) => x.title)).toEqual(["Senior React Developer"]);
    expect(rows[0]!.skills).toEqual(expect.arrayContaining(["React"]));
    expect(rows[0]!.source_name).toBeTruthy();
    const all = await search(`p_query => 'support'`);
    expect(all).toHaveLength(0); // expired
    const withExpired = await search(`p_query => 'support', p_include_expired => true`);
    expect(withExpired).toHaveLength(1);
  });

  it("filters by salary only within the chosen currency", async () => {
    expect(await search(`p_min_salary => 100000, p_salary_currency => 'USD'`)).toHaveLength(1);
    expect(await search(`p_min_salary => 200000, p_salary_currency => 'USD'`)).toHaveLength(0);
    expect(await search(`p_min_salary => 1, p_salary_currency => 'GBP'`)).toHaveLength(0);
  });

  it("filters by category, arrangement and source, and reports the total", async () => {
    const remote = await search(`p_arrangements => '{remote}'`);
    expect(remote.length).toBeGreaterThan(0);
    expect(remote[0]!.total_count).toBe(remote.length);
    expect(await search(`p_categories => '{internship}'`)).toHaveLength(0);
    const jobicyOnly = await search(`p_source_keys => '{jobicy}'`);
    expect(jobicyOnly.map((x) => x.title)).toContain("Event Marketing Associate");
  });

  it("keeps a user's own submitted listings private to them", async () => {
    await asUser(db, other, () =>
      db.query(`insert into public.opportunities (category, title, dedupe_key, is_user_submitted, submitted_by) values ('freelance', 'Private gig react', 'u1', true, $1)`, [other]),
    );
    const rows = await search(`p_query => 'gig'`);
    expect(rows).toHaveLength(0);
  });
});
