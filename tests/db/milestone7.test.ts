import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "a@example.com");
  other = await createAuthUser(db, "b@example.com");
});
afterAll(async () => db?.close());

describe("forwarding addresses", () => {
  it("creates one private token per user, stable until rotated", async () => {
    const [t1, t2, t3] = await asUser(db, user, async () => {
      const a = (await db.query<{ t: string }>(`select public.my_inbound_token() as t`)).rows[0]!.t;
      const b = (await db.query<{ t: string }>(`select public.my_inbound_token() as t`)).rows[0]!.t;
      const c = (await db.query<{ t: string }>(`select public.my_inbound_token(true) as t`)).rows[0]!.t;
      return [a, b, c];
    });
    expect(t1).toMatch(/^[a-z0-9]{16}$/);
    expect(t2).toBe(t1);
    expect(t3).not.toBe(t1);
    await asUser(db, other, async () => {
      expect((await db.query(`select * from public.inbound_addresses`)).rows).toHaveLength(0);
      await expect(db.query(`insert into public.inbound_addresses (user_id, token) values ($1, 'aaaaaaaaaaaaaaaa')`, [other])).rejects.toThrow(/permission denied/);
    });
  });
});

describe("job email links", () => {
  it("lets users link emails only to their own applications", async () => {
    const mine = await asUser(db, user, async () =>
      (await db.query<{ id: string }>(`insert into public.applications (user_id, kind, title, status) values ($1, 'employment', 'Role', 'applied') returning id`, [user])).rows[0]!.id,
    );
    await asUser(db, other, async () => {
      await expect(
        db.query(`insert into public.communication_records (user_id, application_id, direction, channel, origin) values ($1, $2, 'inbound', 'email', 'forwarded')`, [other, mine]),
      ).rejects.toThrow(/does not belong/);
      // A suggestion pointing at someone else's record is silently dropped.
      const r = await db.query<{ suggested_application_id: string | null }>(
        `insert into public.communication_records (user_id, suggested_application_id, review_status, direction, channel, origin) values ($1, $2, 'suggested', 'inbound', 'email', 'forwarded') returning suggested_application_id`,
        [other, mine],
      );
      expect(r.rows[0]!.suggested_application_id).toBeNull();
    });
    await asUser(db, user, async () => {
      await db.query(`insert into public.communication_records (user_id, application_id, direction, channel, origin, external_message_id) values ($1, $2, 'inbound', 'email', 'forwarded', '<m1>')`, [user, mine]);
      await expect(
        db.query(`insert into public.communication_records (user_id, direction, channel, origin, external_message_id) values ($1, 'inbound', 'email', 'forwarded', '<m1>')`, [user]),
      ).rejects.toThrow(/duplicate key/);
    });
  });
});

describe("billing and admin data", () => {
  it("keeps webhook records and other users' subscriptions out of reach", async () => {
    await asUser(db, user, async () => {
      await expect(db.query(`select * from public.billing_events`)).rejects.toThrow(/permission denied/);
      expect((await db.query(`select * from public.subscriptions`)).rows).toHaveLength(1);
      await expect(db.query(`update public.subscriptions set plan_id = (select id from public.subscription_plans where code = 'premium') where user_id = $1`, [user])).resolves.toMatchObject({ affectedRows: 0 });
      expect((await db.query(`select * from public.background_job_logs`)).rows).toHaveLength(0);
    });
  });
});
