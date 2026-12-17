import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "push@example.com");
  other = await createAuthUser(db, "other@example.com");
});
afterAll(async () => db?.close());

describe("push subscriptions", () => {
  it("are private to each user and must be https", async () => {
    await asUser(db, user, async () => {
      await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://fcm.example/abc', 'k', 'a')`, [user]);
      await expect(db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'http://evil.example/x', 'k', 'a')`, [user])).rejects.toThrow();
    });
    await asUser(db, other, async () => {
      expect((await db.query(`select * from public.push_subscriptions`)).rows).toHaveLength(0);
      await expect(db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://fcm.example/zzz', 'k', 'a')`, [user])).rejects.toThrow();
    });
  });
  it("tracks which notifications were pushed", async () => {
    const r = await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'notifications' and column_name = 'pushed_at'`);
    expect(r.rows).toHaveLength(1);
  });
});
