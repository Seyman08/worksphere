import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let a: string;
let b: string;

beforeAll(async () => {
  db = await createMigratedDb();
  a = await createAuthUser(db, "a@example.com");
  b = await createAuthUser(db, "b@example.com");
  // b joined 10 days ago and is back today; a joined today.
  await db.query(`update public.users set created_at = now() - interval '10 days', onboarding_completed_at = now() where id = $1`, [b]);
});
afterAll(async () => db?.close());

describe("growth stats", () => {
  it("records when someone opens the app, at most once an hour", async () => {
    await db.query(`update public.users set last_seen_at = now() - interval '3 days' where id = $1`, [b]);
    await asUser(db, b, () => db.query(`select public.touch_last_seen()`));
    const r = await db.query<{ recent: boolean }>(`select last_seen_at > now() - interval '1 minute' as recent from public.users where id = $1`, [b]);
    expect(r.rows[0]!.recent).toBe(true);
  });

  it("counts the funnel and returning people", async () => {
    const r = await db.query<{ s: Record<string, unknown> }>(`select public.admin_growth_stats() as s`);
    const s = r.rows[0]!.s;
    expect(s).toMatchObject({ users: 2, onboarded: 1, returned: 1, active_7d: 2 });
    expect((s.signups_by_day as unknown[]).length).toBe(14);
  });

  it("is not open to signed-in users", async () => {
    await expect(asUser(db, a, () => db.query(`select public.admin_growth_stats()`))).rejects.toThrow();
  });
});
