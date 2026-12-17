import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "alerts@example.com");
  other = await createAuthUser(db, "other@example.com");
});
afterAll(async () => db?.close());

describe("job alerts", () => {
  it("keeps each person's alerts private", async () => {
    await asUser(db, user, () => db.query(`insert into public.saved_searches (user_id, name, query) values ($1, 'WordPress', 'q=wordpress')`, [user]));
    await asUser(db, other, async () => {
      expect((await db.query(`select * from public.saved_searches`)).rows).toHaveLength(0);
      await expect(db.query(`insert into public.saved_searches (user_id, name) values ($1, 'x')`, [user])).rejects.toThrow();
    });
  });
  it("keeps the sent-listings log server-only", async () => {
    await asUser(db, user, async () => {
      await expect(db.query(`select * from public.saved_search_hits`)).rejects.toThrow(/permission denied/);
    });
  });
  it("adds a job alert limit to every plan", async () => {
    const r = await db.query<{ code: string; n: string }>(`select code, limits->>'job_alerts' as n from public.subscription_plans order by sort_order`);
    expect(r.rows).toEqual([
      { code: "free", n: "3" },
      { code: "pro", n: "20" },
      { code: "premium", n: "50" },
    ]);
  });
});
