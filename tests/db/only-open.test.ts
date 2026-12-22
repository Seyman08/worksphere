import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let me: string;

beforeAll(async () => {
  db = await createMigratedDb();
  me = await createAuthUser(db, "me@example.com");
  await db.query(`insert into public.opportunities (category, title, dedupe_key, status, published_at, liveness_result, liveness_checked_at) values
    ('employment', 'New role', 'a', 'active', now() - interval '2 days', null, null),
    ('employment', 'Old, never checked', 'b', 'active', now() - interval '25 days', null, null),
    ('employment', 'Old, checked open today', 'c', 'active', now() - interval '25 days', 'open', now()),
    ('employment', 'Old, checked open a week ago', 'd', 'active', now() - interval '25 days', 'open', now() - interval '7 days'),
    ('employment', 'Old, could not check', 'e', 'active', now() - interval '25 days', 'unknown', now()),
    ('employment', 'Closed by the check', 'f', 'removed', now() - interval '5 days', 'closed', now())`);
});
afterAll(async () => db?.close());

describe("only open jobs on Discover", () => {
  it("shows new jobs and old ones confirmed open in the last 3 days, nothing else", async () => {
    const rows = await asUser(db, me, async () => (await db.query<{ r: { title: string } }>(`select r from public.search_opportunities() r`)).rows);
    expect(rows.map((x) => x.r.title).sort()).toEqual(["New role", "Old, checked open today"]);
    expect(rows[0]!.r).not.toHaveProperty("search_vector");
  });
});
