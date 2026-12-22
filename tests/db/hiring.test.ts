import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let employer: string;
let applicant: string;
let stranger: string;
let admin: string;
let post: string;
let question: string;
let cv: string;
let application: string;

const LONG = "We need a campaign strategist to plan and run our spring social media launch across TikTok and Instagram.";

async function asService<T>(fn: () => Promise<T>) {
  await db.exec("set role service_role");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  db = await createMigratedDb();
  employer = await createAuthUser(db, "boss@example.com");
  applicant = await createAuthUser(db, "cecilia@example.com");
  stranger = await createAuthUser(db, "stranger@example.com");
  admin = await createAuthUser(db, "admin@example.com");
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [admin]);
  await db.query(`update public.candidate_profiles set headline = 'Campaign strategist', phone = '+44 7000 000000' where user_id = $1`, [applicant]);

  // A CV the applicant owns.
  const doc = await db.query<{ id: string }>(`insert into public.documents (user_id, kind, name) values ($1, 'cv', 'My CV') returning id`, [applicant]);
  const ver = await db.query<{ id: string }>(
    `insert into public.document_versions (document_id, user_id, version_number, storage_path, file_name, mime_type, size_bytes)
     values ($1, $2, 1, $3, 'cv.pdf', 'application/pdf', 1000) returning id`,
    [doc.rows[0]!.id, applicant, `${applicant}/cv.pdf`],
  );
  cv = ver.rows[0]!.id;
});
afterAll(async () => db?.close());

const err = (p: Promise<unknown>, re: RegExp) => expect(p).rejects.toThrow(re);

describe("posting a job", () => {
  it("lets an employer write a draft with questions, which nobody else can see", async () => {
    post = await asUser(db, employer, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.job_posts (employer_id, title, category, company_name, description, cover_letter, pay_min, pay_max, pay_currency, pay_period)
         values ($1, 'Campaign Strategist', 'employment', 'Glow Beauty', $2, 'required', 30000, 35000, 'GBP', 'year') returning id`,
        [employer, LONG],
      );
      const q = await db.query<{ id: string }>(`insert into public.job_post_questions (post_id, prompt, kind) values ($1, 'Are you based in the UK?', 'yes_no') returning id`, [r.rows[0]!.id]);
      question = q.rows[0]!.id;
      return r.rows[0]!.id;
    });
    const seen = await asUser(db, stranger, async () => (await db.query(`select id from public.job_posts`)).rows);
    expect(seen).toHaveLength(0);
  });

  it("doesn't let employers set their own status or payment", async () => {
    await asUser(db, employer, () => err(db.query(`update public.job_posts set status = 'live' where id = $1`, [post]), /permission denied|row-level security/));
    await asUser(db, employer, () => err(db.query(`update public.job_posts set paid_at = now() where id = $1`, [post]), /permission denied/));
    await asUser(db, employer, () => err(db.query(`select public.expire_job_posts()`), /permission denied/));
    await asUser(db, employer, () => err(db.query(`insert into public.hosted_applications (post_id, applicant_id) values ($1, $2)`, [post, employer]), /permission denied/));
  });

  it("needs a proper description before review", async () => {
    await asUser(db, employer, async () => {
      await db.query(`update public.job_posts set description = 'too short' where id = $1`, [post]);
      await err(db.query(`select public.submit_job_post($1)`, [post]), /description_too_short/);
      await db.query(`update public.job_posts set description = $2 where id = $1`, [post, LONG]);
      await db.query(`select public.submit_job_post($1)`, [post]);
    });
  });

  it("locks the post while it's being reviewed", async () => {
    const r = await asUser(db, employer, async () => db.query(`update public.job_posts set title = 'Changed' where id = $1`, [post]));
    expect(r.affectedRows).toBe(0);
  });

  it("only admins can review, and a rejection needs a reason", async () => {
    await asUser(db, employer, () => err(db.query(`select public.review_job_post($1, true)`, [post]), /not_allowed/));
    await asUser(db, admin, () => err(db.query(`select public.review_job_post($1, false, '')`, [post]), /note_required/));
    await asUser(db, admin, () => db.query(`select public.review_job_post($1, true, null)`, [post]));
  });

  it("stays hidden until it goes live, and only the server or an admin can make it live", async () => {
    const listed = await asUser(db, stranger, async () => (await db.query(`select r from public.search_opportunities() r`)).rows);
    expect(listed).toHaveLength(0);
    await asUser(db, employer, () => err(db.query(`select public.activate_job_post($1, 'cs_fake')`, [post]), /not_allowed/));
    await asService(() => db.query(`select public.activate_job_post($1, 'cs_test_123')`, [post]));
    // A second payment notice changes nothing.
    await asService(() => db.query(`select public.activate_job_post($1, 'cs_test_123')`, [post]));
    const row = (await db.query<{ status: string; paid_at: string | null; opportunity_id: string }>(`select status, paid_at, opportunity_id from public.job_posts where id = $1`, [post])).rows[0]!;
    expect(row.status).toBe("live");
    expect(row.paid_at).not.toBeNull();
    const found = await asUser(db, stranger, async () => (await db.query<{ r: { title: string; source_key: string; salary_min: number } }>(`select r from public.search_opportunities() r`)).rows);
    expect(found.map((f) => f.r.title)).toEqual(["Campaign Strategist"]);
    expect(found[0]!.r.source_key).toBe("worksphere");
    expect(Number(found[0]!.r.salary_min)).toBe(30000);
  });
});

describe("applying", () => {
  it("checks the cover letter, answers and CV owner", async () => {
    await asUser(db, applicant, async () => {
      await err(db.query(`select public.apply_to_job_post($1, $2, null, $3)`, [post, cv, JSON.stringify([{ question_id: question, answer: "yes" }])]), /cover_letter_required/);
      await err(db.query(`select public.apply_to_job_post($1, $2, 'Hello', '[]')`, [post, cv]), /answer_required/);
    });
    await asUser(db, stranger, () =>
      err(db.query(`select public.apply_to_job_post($1, $2, 'Hi', $3)`, [post, cv, JSON.stringify([{ question_id: question, answer: "yes" }])]), /cv_not_found/),
    );
    await asUser(db, employer, () => err(db.query(`select public.apply_to_job_post($1, null, 'Hi', $2)`, [post, JSON.stringify([{ question_id: question, answer: "no" }])]), /own_post/));
  });

  it("creates the application and adds it to the applicant's tracker", async () => {
    application = await asUser(db, applicant, async () => {
      const r = await db.query<{ id: string }>(`select public.apply_to_job_post($1, $2, 'I would love this role.', $3) as id`, [
        post, cv, JSON.stringify([{ question_id: question, answer: "yes" }, { question_id: crypto.randomUUID(), answer: "ignored" }]),
      ]);
      return r.rows[0]!.id;
    });
    const a = (await db.query<{ answers: { answer: string }[]; applicant_snapshot: { headline: string; email: string }; pipeline_application_id: string }>(
      `select answers, applicant_snapshot, pipeline_application_id from public.hosted_applications where id = $1`, [application],
    )).rows[0]!;
    expect(a.answers.map((x) => x.answer)).toEqual(["yes"]);
    expect(a.applicant_snapshot.headline).toBe("Campaign strategist");
    const track = (await db.query<{ status: string; user_id: string }>(`select status, user_id from public.applications where id = $1`, [a.pipeline_application_id])).rows[0]!;
    expect(track).toEqual({ status: "applied", user_id: applicant });
    await asUser(db, applicant, () => err(db.query(`select public.apply_to_job_post($1, null, 'again', $2)`, [post, JSON.stringify([{ question_id: question, answer: "yes" }])]), /already_applied/));
  });

  it("shows the application to the applicant and the employer only", async () => {
    const count = async (u: string) => asUser(db, u, async () => (await db.query(`select id from public.hosted_applications`)).rows.length);
    expect(await count(applicant)).toBe(1);
    expect(await count(employer)).toBe(1);
    expect(await count(stranger)).toBe(0);
  });
});

describe("after applying", () => {
  it("lets only the employer move stages, and keeps the applicant's tracker in step", async () => {
    await asUser(db, applicant, () => err(db.query(`select public.set_hosted_stage($1, 'hired')`, [application]), /not_found/));
    await asUser(db, employer, () => db.query(`select public.set_hosted_stage($1, 'interview')`, [application]));
    const status = (await db.query<{ status: string }>(`select a.status from public.applications a join public.hosted_applications h on h.pipeline_application_id = a.id where h.id = $1`, [application])).rows[0]!;
    expect(status.status).toBe("interview");
  });

  it("keeps notes and ratings away from the applicant", async () => {
    await asUser(db, employer, async () => {
      await db.query(`select public.add_hosted_note($1, 'Strong portfolio')`, [application]);
      await db.query(`select public.rate_hosted_application($1, 5::smallint)`, [application]);
    });
    await asUser(db, applicant, () => err(db.query(`select public.add_hosted_note($1, 'sneaky')`, [application]), /not_found/));
    const notes = await asUser(db, applicant, async () => (await db.query(`select id from public.hosted_application_notes`)).rows.length);
    expect(notes).toBe(0);
  });

  it("lets both sides message, and nobody else", async () => {
    await asUser(db, employer, () => db.query(`select public.send_hosted_message($1, 'Can you do Tuesday?')`, [application]));
    await asUser(db, applicant, () => db.query(`select public.send_hosted_message($1, 'Yes, Tuesday works')`, [application]));
    await asUser(db, stranger, () => err(db.query(`select public.send_hosted_message($1, 'hi')`, [application]), /not_found/));
    const seen = await asUser(db, stranger, async () => (await db.query(`select id from public.hosted_messages`)).rows.length);
    expect(seen).toBe(0);
    await asUser(db, applicant, () => db.query(`select public.mark_hosted_messages_read($1)`, [application]));
    const unread = (await db.query<{ n: number }>(`select count(*)::int as n from public.hosted_messages where read_at is null`)).rows[0]!.n;
    expect(unread).toBe(1); // the applicant's own message, unread by the employer
  });

  it("lets the applicant withdraw, which stops stage changes", async () => {
    await asUser(db, applicant, () => db.query(`select public.withdraw_hosted_application($1)`, [application]));
    await asUser(db, employer, () => err(db.query(`select public.set_hosted_stage($1, 'offer')`, [application]), /withdrawn/));
  });

  it("closes and expires posts, taking the listing down", async () => {
    await db.query(`update public.job_posts set live_until = now() - interval '1 day' where id = $1`, [post]);
    const n = await asService(async () => (await db.query<{ n: number }>(`select public.expire_job_posts() as n`)).rows[0]!.n);
    expect(n).toBe(1);
    const listed = await asUser(db, stranger, async () => (await db.query(`select r from public.search_opportunities() r`)).rows);
    expect(listed).toHaveLength(0);
    await asUser(db, applicant, () => err(db.query(`select public.apply_to_job_post($1)`, [post]), /not_open/));
  });
});
