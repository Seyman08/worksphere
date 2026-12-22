import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let me: string;

beforeAll(async () => {
  db = await createMigratedDb();
  me = await createAuthUser(db, "me@example.com");
  await db.query(`insert into public.opportunities (category, title, dedupe_key, status, published_at, liveness_result, liveness_checked_at) values
    ('employment', 'Checked open today', 'a', 'active', now() - interval '25 days', 'open', now()),
    ('employment', 'Brand new, not checked yet', 'b', 'active', now(), null, null),
    ('employment', 'Checked open a week ago', 'c', 'active', now() - interval '9 days', 'open', now() - interval '7 days'),
    ('employment', 'Site blocks our checks', 'd', 'active', now(), 'unknown', now()),
    ('employment', 'Closed by the check', 'e', 'removed', now(), 'closed', now()),
    ('employment', 'On a company board, seen today', 'f', 'active', now() - interval '40 days', null, null),
    ('employment', 'On a company board, last seen 5 days ago', 'g', 'active', now(), null, null)`);
  const src = await db.query<{ id: string }>(`select id from public.opportunity_sources where key = 'greenhouse'`);
  await db.query(
    `insert into public.opportunity_source_records (source_id, opportunity_id, external_id, raw_payload, content_hash, last_seen_at)
     select $1, id, dedupe_key, '{}'::jsonb, 'h', case when dedupe_key = 'f' then now() else now() - interval '5 days' end from public.opportunities where dedupe_key in ('f', 'g')`,
    [src.rows[0]!.id],
  );
});
afterAll(async () => db?.close());

describe("only jobs with proof they're open", () => {
  it("shows jobs confirmed open in the last 3 days or on a company's live board in the last 2 days, nothing else", async () => {
    const rows = await asUser(db, me, async () => (await db.query<{ r: { title: string } }>(`select r from public.search_opportunities() r`)).rows);
    expect(rows.map((x) => x.r.title).sort()).toEqual(["Checked open today", "On a company board, seen today"]);
  });
});
