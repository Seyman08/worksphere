import { describe, expect, it } from "vitest";
import { createMigratedDb } from "./harness";

const mk = (id: string, title: string, hash = id) => ({
  external_id: id, external_url: "https://x.example/" + id, content_hash: hash, raw: {}, skills: [],
  employment: null, contract: null, internship: null, freelance: null,
  opportunity: { category: "employment", title, description: null, organisation_name: id.split(":")[0], country: "NG", city: "Lagos", location_text: "Lagos, Nigeria",
    arrangement: "unspecified", industry: null, original_url: "https://x.example/" + id, apply_url: "https://x.example/" + id,
    published_at: null, deadline_at: null, expires_at: null, dedupe_key: "k-" + id },
});

describe("ingest_seen: the quick check before saving in full", () => {
  it("marks unchanged jobs as seen and says which are new or changed", async () => {
    const db = await createMigratedDb();
    const src = (await db.query<{ id: string }>(`select id from public.opportunity_sources where key = 'greenhouse'`)).rows[0]!.id;
    await db.query(`select public.ingest_batch($1, $2::jsonb)`, [src, JSON.stringify([mk("moniepoint:1", "Analyst"), mk("moniepoint:2", "Engineer")])]);
    // Pretend both were last seen three days ago and had expired: proof ran out.
    await db.query(`set session_replication_role = replica`);
    await db.query(`update public.opportunity_source_records set last_seen_at = now() - interval '3 days'`);
    await db.query(`update public.opportunities set status = 'expired', open_proof_until = now() - interval '1 day', last_verified_at = now() - interval '3 days'`);
    await db.query(`set session_replication_role = origin`);

    const r = await db.query<{ result: { unchanged: number; new: string[]; changed: string[] } }>(
      `select public.ingest_seen($1, $2::jsonb) as result`,
      [src, JSON.stringify([
        { external_id: "moniepoint:1", content_hash: "moniepoint:1" }, // unchanged
        { external_id: "moniepoint:2", content_hash: "edited" }, // changed
        { external_id: "moniepoint:3", content_hash: "x" }, // new
      ])],
    );
    expect(r.rows[0]!.result).toEqual({ unchanged: 1, new: ["moniepoint:3"], changed: ["moniepoint:2"] });

    const o = await db.query<{ title: string; status: string; open: boolean }>(
      `select title, status, coalesce(open_proof_until > now(), false) as open from public.opportunities order by title`,
    );
    // The unchanged one is back, with fresh proof it's open (Greenhouse lists only open jobs).
    // The changed one is left for the full save.
    expect(o.rows).toEqual([
      { title: "Analyst", status: "active", open: true },
      { title: "Engineer", status: "expired", open: false },
    ]);
  });

  it("cannot be called by signed-in users", async () => {
    const db = await createMigratedDb();
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', 'public.ingest_seen(uuid, jsonb)', 'execute') as ok`,
    );
    expect(rows[0]!.ok).toBe(false);
  });
});
