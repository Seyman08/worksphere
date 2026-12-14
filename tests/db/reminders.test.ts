import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;
let appId: string;

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const reminders = () =>
  db.query<{ auto_key: string; title: string; due_at: Date; kind: string; completed_at: Date | null; notified_at: Date | null }>(
    `select auto_key, title, due_at, kind, completed_at, notified_at from public.reminders where user_id = $1 order by auto_key`, [user]);

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "rem@example.com");
  other = await createAuthUser(db, "other@example.com");
});
afterAll(async () => db?.close());

describe("automatic reminders", () => {
  it("creates a follow-up reminder from the application's date", async () => {
    await asUser(db, user, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.applications (user_id, kind, title, organisation_name, status, follow_up_at) values ($1, 'employment', 'Designer', 'Acme', 'applied', $2) returning id`,
        [user, inDays(3)],
      );
      appId = r.rows[0]!.id;
      const rows = (await reminders()).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ auto_key: `follow_up:${appId}`, title: "Follow up: Designer at Acme", kind: "follow_up" });
    });
  });

  it("adds interview reminders a day before, and removes them when the interview is removed", async () => {
    await asUser(db, user, async () => {
      const at = inDays(5);
      await db.query(`update public.applications set interview_details = $2::jsonb where id = $1`, [appId, JSON.stringify([{ at, kind: "Video call", location: "Zoom" }])]);
      let rows = (await reminders()).rows.filter((r) => r.auto_key.startsWith("interview:"));
      expect(rows).toHaveLength(1);
      expect(rows[0]!.title).toBe("Interview: Video call for Designer at Acme");
      expect(Math.round((Date.parse(at) - rows[0]!.due_at.getTime()) / 3_600_000)).toBe(24);
      await db.query(`update public.applications set interview_details = '[]' where id = $1`, [appId]);
      rows = (await reminders()).rows.filter((r) => r.auto_key.startsWith("interview:"));
      expect(rows).toHaveLength(0);
    });
  });

  it("reopens a completed reminder when its date changes, and clears open ones when the application closes", async () => {
    await asUser(db, user, async () => {
      await db.query(`update public.reminders set completed_at = now() where auto_key = $1`, [`follow_up:${appId}`]);
      await db.query(`update public.applications set follow_up_at = $2 where id = $1`, [appId, inDays(7)]);
      expect((await reminders()).rows[0]!.completed_at).toBeNull();
      await db.query(`update public.applications set status = 'rejected' where id = $1`, [appId]);
      expect((await reminders()).rows).toHaveLength(0);
    });
  });
});

describe("delivery", () => {
  it("turns due reminders into notifications once, only for the signed-in user", async () => {
    await asUser(db, user, async () => {
      await db.query(`insert into public.reminders (user_id, title, due_at) values ($1, 'Past one', $2), ($1, 'Future one', $3)`, [user, inDays(-1), inDays(2)]);
    });
    await asUser(db, other, async () => {
      await db.query(`insert into public.reminders (user_id, title, due_at) values ($1, 'Someone else', $2)`, [other, inDays(-1)]);
      expect((await db.query<{ n: number }>(`select public.deliver_my_due_reminders() as n`)).rows[0]!.n).toBe(1);
    });
    await asUser(db, user, async () => {
      expect((await db.query<{ n: number }>(`select public.deliver_my_due_reminders() as n`)).rows[0]!.n).toBe(1);
      expect((await db.query<{ n: number }>(`select public.deliver_my_due_reminders() as n`)).rows[0]!.n).toBe(0);
      const n = await db.query<{ title: string; link_path: string }>(`select title, link_path from public.notifications`);
      expect(n.rows).toEqual([{ title: "Past one", link_path: "/reminders" }]);
      await db.query(`select public.mark_all_notifications_read()`);
      expect((await db.query(`select 1 from public.notifications where read_at is null`)).rows).toHaveLength(0);
    });
  });

  it("respects the in-app setting", async () => {
    await db.query(`update public.notification_preferences set in_app_enabled = false where user_id = $1`, [other]);
    await asUser(db, other, async () => {
      await db.query(`insert into public.reminders (user_id, title, due_at) values ($1, 'Quiet', $2)`, [other, inDays(-1)]);
      await db.query(`select public.deliver_my_due_reminders()`);
      expect((await db.query(`select 1 from public.notifications where title = 'Quiet'`)).rows).toHaveLength(0);
    });
  });

  it("keeps the all-users delivery for the server only", async () => {
    await asUser(db, user, async () => {
      await expect(db.query(`select public.deliver_due_reminders(null)`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select public.upsert_auto_reminder($1, 'x', 'custom', 't', null, now(), null, null)`, [other])).rejects.toThrow(/permission denied/);
    });
  });
});

describe("report counts", () => {
  it("shows how many people reported a listing without revealing who", async () => {
    const opp = await db.query<{ id: string }>(
      `insert into public.opportunities (category, title, dedupe_key, status) values ('employment', 'Job', 'k-report', 'active') returning id`,
    );
    const id = opp.rows[0]!.id;
    for (const u of [user, other]) {
      await asUser(db, u, () => db.query(`insert into public.opportunity_reports (opportunity_id, user_id, reason) values ($1, $2, 'scam')`, [id, u]));
    }
    await asUser(db, user, async () => {
      expect((await db.query<{ n: number }>(`select public.opportunity_open_report_count($1) as n`, [id])).rows[0]!.n).toBe(2);
      expect((await db.query(`select * from public.opportunity_reports`)).rows).toHaveLength(1);
    });
  });
});
