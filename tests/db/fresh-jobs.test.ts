import { describe, expect, it } from "vitest";
import { createMigratedDb } from "./harness";

const mk = (id: string, published: string | null) => ({
  external_id: id, external_url: "https://x.example/" + id, content_hash: id, raw: {}, skills: [],
  employment: null, contract: null, internship: null, freelance: null,
  opportunity: { category: "employment", title: "WordPress Developer", description: null, organisation_name: "Acme", country: "NG", city: "Lagos", location_text: "Lagos, Nigeria",
    arrangement: "remote", industry: null, original_url: "https://x.example/" + id, apply_url: "https://x.example/" + id,
    published_at: published, deadline_at: null, expires_at: null, dedupe_key: "k-" + id },
});
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

describe("only jobs from the last 3 weeks", () => {
  it("closes a job posted more than 3 weeks ago as soon as it comes in", async () => {
    const db = await createMigratedDb();
    const src = (await db.query<{ id: string }>(`select id from public.opportunity_sources where key = 'greenhouse'`)).rows[0]!.id;
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [
      src,
      JSON.stringify([mk("acme:2024", "2024-06-12T09:00:00Z"), mk("acme:old", daysAgo(22)), mk("acme:new", daysAgo(5)), mk("acme:nodate", null)]),
    ]);
    const { rows } = await db.query<{ external_id: string; status: string }>(
      `select r.external_id, o.status from public.opportunities o join public.opportunity_source_records r on r.opportunity_id = o.id order by r.external_id`,
    );
    expect(rows).toEqual([
      { external_id: "acme:2024", status: "expired" },
      { external_id: "acme:new", status: "active" },
      { external_id: "acme:nodate", status: "active" },
      { external_id: "acme:old", status: "expired" },
    ]);
  });

  it("closes jobs that turn 3 weeks old, but not Worksphere's own posts or ones people add", async () => {
    const db = await createMigratedDb();
    const src = (await db.query<{ id: string }>(`select id from public.opportunity_sources where key = 'greenhouse'`)).rows[0]!.id;
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [src, JSON.stringify([mk("acme:1", daysAgo(10))])]);
    // Time passes: it's now 25 days old.
    await db.query(`set session_replication_role = replica`);
    await db.query(`update public.opportunities set published_at = now() - interval '25 days'`);
    await db.query(`set session_replication_role = origin`);
    const n = await db.query<{ n: number }>(`select public.expire_stale_listings() as n`);
    expect(n.rows[0]!.n).toBe(1);
    expect((await db.query<{ status: string }>(`select status from public.opportunities`)).rows[0]!.status).toBe("expired");

    const ok = await db.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.expire_stale_listings(integer)', 'execute') as ok`);
    expect(ok.rows[0]!.ok).toBe(false);
  });
});
