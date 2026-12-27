import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
const users: string[] = [];

beforeAll(async () => {
  db = await createMigratedDb();
  for (let i = 0; i < 7; i++) users.push(await createAuthUser(db, `u${i}@example.com`));
  await db.query(`update public.users set full_name = 'Ada Obi' where id = $1`, [users[0]]);
});
afterAll(async () => db?.close());

/** An application to a company, applied `daysAgo`, optionally moved to `to` after `replyDays`. */
async function apply(user: string, company: string, daysAgo: number, to?: string, replyDays = 4) {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.applications (user_id, kind, title, organisation_name, status, applied_at)
     values ($1, 'employment', 'Analyst', $2, 'applied', now() - make_interval(days => $3)) returning id`,
    [user, company, daysAgo],
  );
  const id = rows[0]!.id;
  if (to) {
    await db.query(`update public.applications set status = $2 where id = $1`, [id, to]);
    // The trigger logs the change "now": move it to when the reply came.
    await db.query(`set session_replication_role = replica`);
    await db.query(
      `update public.application_events set occurred_at = now() - make_interval(days => $2) where application_id = $1 and event_type = 'status_changed'`,
      [id, daysAgo - replyDays],
    );
    await db.query(`set session_replication_role = origin`);
  }
  return id;
}

describe("employer reply score", () => {
  it("shows how many members heard back and how fast, once 5+ applied", async () => {
    await apply(users[0]!, "Moniepoint Inc.", 40, "interview", 3);
    await apply(users[1]!, "Moniepoint", 35, "rejected", 5);
    await apply(users[2]!, "moniepoint", 30, "interview", 9);
    await apply(users[3]!, "Moniepoint", 30); // no reply after a month
    await apply(users[4]!, "Moniepoint", 25); // no reply
    await apply(users[5]!, "Moniepoint", 2); // too fresh to count against them
    const { rows } = await db.query(`select * from public.employer_reply_stats(array['moniepoint'])`);
    expect(rows).toEqual([{ company_key: "moniepoint", applicants: 5, replied: 3, median_days: "5" }]);
  });

  it("shows nothing for fewer than 5 members", async () => {
    await apply(users[0]!, "Tiny Startup", 30, "interview");
    const { rows } = await db.query(`select * from public.employer_reply_stats(array['tiny startup'])`);
    expect(rows).toEqual([]);
  });
});

describe("real salaries", () => {
  const share = (u: string, title: string, amount: number, city = "Lagos") =>
    asUser(db, u, () =>
      db.query(`insert into public.salary_reports (user_id, role_title, city, country, currency, monthly_amount) values ($1, $2, $3, 'NG', 'NGN', $4)`, [u, title, city, amount]),
    );

  it("gives a range for a role once 3+ members shared, matching across seniority", async () => {
    await share(users[0]!, "Product Manager", 800000);
    await share(users[1]!, "Senior Product Manager, Lending", 1200000);
    const two = await asUser(db, users[6]!, () => db.query(`select * from public.salary_insights('Product Manager', 'NG', 'Lagos')`));
    expect(two.rows).toEqual([]);
    await share(users[2]!, "Product Manager (B2C)", 1000000);
    const r = await asUser(db, users[6]!, () => db.query<{ scope: string; people: number; median: string }>(`select * from public.salary_insights('Lead Product Manager', 'NG', 'Lagos')`));
    expect(r.rows.map((x) => [x.scope, x.people, Number(x.median)])).toEqual([
      ["city", 3, 1000000],
      ["country", 3, 1000000],
    ]);
  });

  it("members can't change a figure after sharing, or fake a referral request", async () => {
    await expect(asUser(db, users[0]!, () => db.query(`update public.salary_reports set monthly_amount = 1`))).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, users[0]!, () =>
        db.query(`insert into public.referral_requests (offer_id, referrer_id, requester_id, company_key, organisation_name, message) select id, user_id, $1, 'x', 'x', 'please refer me now' from public.referral_offers limit 1`, [users[0]]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("keeps each member's figure private", async () => {
    const { rows } = await asUser(db, users[6]!, () => db.query(`select * from public.salary_reports`));
    expect(rows).toEqual([]);
  });
});

describe("referral finder", () => {
  it("asks members who offered, shares contact only once they accept", async () => {
    await asUser(db, users[1]!, () => db.query(`insert into public.referral_offers (user_id, organisation_name) values ($1, 'Kuda Technologies Ltd')`, [users[1]]));
    const count = await asUser(db, users[0]!, () => db.query<{ n: number }>(`select public.referral_offer_count('kuda technologies') as n`));
    expect(count.rows[0]!.n).toBe(1);

    const sent = await asUser(db, users[0]!, () =>
      db.query<{ n: number }>(`select public.request_referral('Kuda', null, 'Data Analyst', 'Hi! I would love a referral for the data analyst role.') as n`),
    );
    expect(sent.rows[0]!.n).toBe(1);
    // Asking again while one is pending is refused.
    await expect(asUser(db, users[0]!, () => db.query(`select public.request_referral('Kuda', null, 'x', 'Hi again, any news on this one?')`))).rejects.toThrow(/already asked/);

    const before = await asUser(db, users[0]!, () => db.query<{ other_email: string | null; other_name: string | null }>(`select * from public.my_referral_requests()`));
    expect(before.rows[0]).toMatchObject({ other_email: null, other_name: null });

    const incoming = await asUser(db, users[1]!, () => db.query<{ id: string; other_name: string; other_email: string | null }>(`select * from public.my_referral_requests()`));
    expect(incoming.rows[0]).toMatchObject({ other_name: "Ada Obi", other_email: null });
    await asUser(db, users[1]!, () => db.query(`select public.answer_referral($1, true)`, [incoming.rows[0]!.id]));

    const after = await asUser(db, users[0]!, () => db.query<{ status: string; other_email: string }>(`select * from public.my_referral_requests()`));
    expect(after.rows[0]).toMatchObject({ status: "accepted", other_email: "u1@example.com" });
    const note = await db.query<{ title: string }>(`select title from public.notifications where user_id = $1 and type = 'referral_answer'`, [users[0]]);
    expect(note.rows[0]!.title).toContain("will refer you at Kuda");
  });

  it("can't be answered by anyone but the referrer", async () => {
    const { rows } = await db.query<{ id: string }>(`select id from public.referral_requests limit 1`);
    await expect(asUser(db, users[3]!, () => db.query(`select public.answer_referral($1, true)`, [rows[0]!.id]))).rejects.toThrow(/not found/);
  });
});

describe("real interview questions", () => {
  it("shows questions members were asked, with no names", async () => {
    await asUser(db, users[2]!, () =>
      db.query(`insert into public.interview_reports (user_id, organisation_name, role_title, stage, questions) values ($1, 'Renmoney', 'Growth Manager', 'first_interview', array['Walk me through a growth experiment.', 'Why Renmoney?'])`, [users[2]]),
    );
    const { rows } = await asUser(db, users[5]!, () => db.query<{ question: string; role_title: string }>(`select * from public.company_interview_questions('renmoney')`));
    expect(rows.map((r) => r.question).sort()).toEqual(["Walk me through a growth experiment.", "Why Renmoney?"]);
    expect(Object.keys(rows[0]!)).not.toContain("user_id");
  });

  it("never shows questions an admin hid", async () => {
    await db.query(`update public.interview_reports set hidden = true where organisation_name = 'Renmoney'`);
    const { rows } = await asUser(db, users[5]!, () => db.query(`select * from public.company_interview_questions('renmoney')`));
    expect(rows).toEqual([]);
  });

  it("members can't unhide or edit shared questions", async () => {
    await expect(asUser(db, users[2]!, () => db.query(`update public.interview_reports set hidden = false`))).rejects.toThrow(/permission denied/);
    const { rows } = await db.query<{ hidden: boolean }>(`select hidden from public.interview_reports where organisation_name = 'Renmoney'`);
    expect(rows.every((r) => r.hidden)).toBe(true);
  });
});
