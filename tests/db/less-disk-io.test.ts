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

async function setup() {
  const db = await createMigratedDb();
  const src = (await db.query<{ id: string }>(`select id from public.opportunity_sources where key = 'greenhouse'`)).rows[0]!.id;
  return { db, src };
}
const seen = (db: Awaited<ReturnType<typeof createMigratedDb>>, src: string, ids: string[]) =>
  db.query(`select public.ingest_seen($1, $2::jsonb)`, [src, JSON.stringify(ids.map((id) => ({ external_id: id, content_hash: id })))]);
const updatedAt = async (db: Awaited<ReturnType<typeof createMigratedDb>>) =>
  (await db.query<{ u: string }>(`select updated_at::text as u from public.opportunities`)).rows[0]!.u;

describe("fewer rewrites of unchanged jobs", () => {
  it("doesn't rewrite a job seen again soon after", async () => {
    const { db, src } = await setup();
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [src, JSON.stringify([mk("acme:1", daysAgo(2))])]);
    await seen(db, src, ["acme:1"]);
    const before = await updatedAt(db);
    await seen(db, src, ["acme:1"]);
    expect(await updatedAt(db)).toBe(before);
  });

  it("keeps proof it's open, renewing it once less than a day is left", async () => {
    const { db, src } = await setup();
    await db.query(`update public.opportunity_sources set lists_only_open = true where id = $1`, [src]);
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [src, JSON.stringify([mk("acme:1", daysAgo(2))])]);
    await seen(db, src, ["acme:1"]);
    const proof = async () => (await db.query<{ p: string | null }>(`select open_proof_until::text as p from public.opportunities`)).rows[0]!.p;
    expect(await proof()).not.toBeNull();
    // Nearly run out: renewed.
    await db.query(`set session_replication_role = replica`);
    await db.query(`update public.opportunities set open_proof_until = now() + interval '6 hours'`);
    await db.query(`set session_replication_role = origin`);
    await seen(db, src, ["acme:1"]);
    const ok = await db.query<{ ok: boolean }>(`select open_proof_until > now() + interval '1 day' as ok from public.opportunities`);
    expect(ok.rows[0]!.ok).toBe(true);
  });

  it("leaves jobs older than 3 weeks closed when a board lists them again", async () => {
    const { db, src } = await setup();
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [src, JSON.stringify([mk("acme:old", daysAgo(30))])]);
    const before = await updatedAt(db);
    await seen(db, src, ["acme:old"]);
    const row = (await db.query<{ status: string; u: string }>(`select status, updated_at::text as u from public.opportunities`)).rows[0]!;
    expect(row.status).toBe("expired");
    expect(row.u).toBe(before);
  });
});
