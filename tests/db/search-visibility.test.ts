import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let me: string;
let other: string;

beforeAll(async () => {
  db = await createMigratedDb();
  me = await createAuthUser(db, "me@example.com");
  other = await createAuthUser(db, "other@example.com");
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [me]);
  await db.query(
    `insert into public.opportunities (category, title, dedupe_key, status, is_user_submitted, submitted_by, published_at) values
      ('employment', 'Public role', 'p1', 'active', false, null, now()),
      ('employment', 'Expired role', 'p2', 'expired', false, null, now()),
      ('employment', 'My private role', 'm1', 'active', true, $1, now()),
      ('employment', 'Their private role', 'o1', 'active', true, $2, now())`,
    [me, other],
  );
  await db.query(`update public.opportunities set liveness_result = 'open', liveness_checked_at = now()`);
});
afterAll(async () => db?.close());

const titles = (rows: { r: { title: string } }[]) => rows.map((x) => x.r.title).sort();

describe("Discover search visibility", () => {
  it("shows public listings and your own, never other people's private ones (even to admins)", async () => {
    const rows = await asUser(db, me, async () => (await db.query<{ r: { title: string } }>(`select r from public.search_opportunities() r`)).rows);
    expect(titles(rows)).toEqual(["My private role", "Public role"]);
  });
  it("can include expired listings, still without other people's private ones", async () => {
    const theirs = await asUser(db, other, async () => (await db.query<{ r: { title: string } }>(`select r from public.search_opportunities(p_include_expired => true) r`)).rows);
    expect(titles(theirs)).toEqual(["Expired role", "Public role", "Their private role"]);
  });
  it("can't be called without signing in", async () => {
    await db.query("set role anon");
    await expect(db.query(`select * from public.search_opportunities()`)).rejects.toThrow(/permission denied/);
    await db.query("reset role");
  });
});
