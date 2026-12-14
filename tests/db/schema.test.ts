import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

const REQUIRED_TABLES = [
  "users", "user_roles", "subscriptions", "subscription_plans", "candidate_profiles",
  "profile_variants", "skills", "profile_skills", "work_experiences", "educations",
  "certifications", "portfolio_items", "opportunity_sources", "source_permissions",
  "source_sync_logs", "opportunities", "employment_details", "freelance_details",
  "contract_details", "internship_details", "opportunity_source_records", "opportunity_skills",
  "saved_opportunities", "opportunity_collections", "applications", "application_events",
  "application_documents", "documents", "document_versions", "reminders", "notifications",
  "notification_preferences", "email_integrations", "email_events", "communication_records",
  "ai_generations", "opportunity_reports", "organisation_records", "client_records",
  "audit_logs", "user_activity", "background_job_logs",
];

let db: PGlite;
let alice: string;
let bob: string;

beforeAll(async () => {
  db = await createMigratedDb();
  alice = await createAuthUser(db, "alice@example.com");
  bob = await createAuthUser(db, "bob@example.com");
});

afterAll(async () => {
  await db?.close();
});

async function insertOpportunity(extra = ""): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.opportunities (category, title, organisation_name, dedupe_key ${extra ? ", " + extra.split("=")[0] : ""})
     values ('employment', 'Frontend Engineer', 'Acme', $1 ${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
    [crypto.randomUUID()],
  );
  return r.rows[0]!.id;
}

describe("schema", () => {
  it("creates every table in the specification", async () => {
    const r = await db.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'public'`);
    const names = new Set(r.rows.map((row) => row.tablename));
    for (const table of REQUIRED_TABLES) expect(names, table).toContain(table);
  });

  it("enables RLS on every public table", async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(r.rows.map((row) => row.relname)).toEqual([]);
  });

  it("provisions profile, role, preferences and free plan for a new user", async () => {
    const r = await db.query<{ role: string; plan: string; prefs: number; profile: number }>(
      `select (select role::text from public.user_roles where user_id = $1) as role,
              (select p.code from public.subscriptions s join public.subscription_plans p on p.id = s.plan_id where s.user_id = $1) as plan,
              (select count(*)::int from public.notification_preferences where user_id = $1) as prefs,
              (select count(*)::int from public.candidate_profiles where user_id = $1) as profile`,
      [alice],
    );
    expect(r.rows[0]).toEqual({ role: "user", plan: "free", prefs: 1, profile: 1 });
  });
});

describe("privileges", () => {
  it("lets a signed-in user use their own profile through the API role", async () => {
    const r = await asUser(db, alice, () =>
      db.query(`update public.candidate_profiles set city = 'Lagos', preferred_arrangements = '{remote}' where user_id = $1`, [alice]),
    );
    expect(r.affectedRows).toBe(1);
  });

  it("gives anonymous visitors nothing but plans", async () => {
    await db.exec(`set role anon`);
    try {
      const plans = await db.query(`select code from public.subscription_plans`);
      expect(plans.rows.length).toBeGreaterThan(0);
      await expect(db.query(`select * from public.opportunities`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe("row level security", () => {
  it("isolates profiles between users", async () => {
    await asUser(db, alice, () =>
      db.query(`update public.candidate_profiles set headline = 'Alice headline' where user_id = $1`, [alice]),
    );
    const seenByBob = await asUser(db, bob, () =>
      db.query(`select headline from public.candidate_profiles where user_id = $1`, [alice]),
    );
    expect(seenByBob.rows).toHaveLength(0);
    const updatedByBob = await asUser(db, bob, () =>
      db.query(`update public.candidate_profiles set headline = 'hacked' where user_id = $1`, [alice]),
    );
    expect(updatedByBob.affectedRows ?? 0).toBe(0);
  });

  it("stops a user inserting rows for someone else", async () => {
    await expect(
      asUser(db, bob, () =>
        db.query(
          `insert into public.work_experiences (user_id, organisation, job_title, start_date) values ($1, 'X', 'Y', '2020-01-01')`,
          [alice],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("does not let users change their own subscription or role", async () => {
    await expect(
      asUser(db, alice, () => db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [alice])),
    ).rejects.toThrow();
    const r = await asUser(db, alice, () =>
      db.query(`update public.subscriptions set status = 'canceled' where user_id = $1`, [alice]),
    );
    expect(r.affectedRows ?? 0).toBe(0);
  });

  it("does not let users change their email or deletion columns directly", async () => {
    await expect(
      asUser(db, alice, () => db.query(`update public.users set email = 'x@y.z' where id = $1`, [alice])),
    ).rejects.toThrow(/permission denied/);
  });

  it("hides user-submitted listings from other users but shows ingested ones", async () => {
    const ingested = await insertOpportunity();
    const submitted = await asUser(db, alice, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.opportunities (category, title, dedupe_key, is_user_submitted, submitted_by)
         values ('freelance', 'Logo design', 'u-1', true, $1) returning id`,
        [alice],
      );
      return r.rows[0]!.id;
    });
    const bobView = await asUser(db, bob, () =>
      db.query<{ id: string }>(`select id from public.opportunities where id = any($1::uuid[])`, [[ingested, submitted]]),
    );
    expect(bobView.rows.map((r) => r.id)).toEqual([ingested]);
  });

  it("prevents duplicate saves of the same opportunity", async () => {
    const opp = await insertOpportunity();
    await asUser(db, alice, () =>
      db.query(`insert into public.saved_opportunities (user_id, opportunity_id) values ($1, $2)`, [alice, opp]),
    );
    await expect(
      asUser(db, alice, () =>
        db.query(`insert into public.saved_opportunities (user_id, opportunity_id) values ($1, $2)`, [alice, opp]),
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it("hides email OAuth token ciphertext from the client role", async () => {
    await db.query(
      `insert into public.email_integrations (user_id, provider, email_address, token_ciphertext) values ($1, 'gmail', 'a@gmail.com', 'secret')`,
      [alice],
    );
    await expect(
      asUser(db, alice, () => db.query(`select token_ciphertext from public.email_integrations`)),
    ).rejects.toThrow(/permission denied/);
    const ok = await asUser(db, alice, () => db.query(`select provider from public.email_integrations`));
    expect(ok.rows).toHaveLength(1);
  });

  it("only lets users read storage objects in their own folder", async () => {
    await db.query(
      `insert into storage.objects (bucket_id, name) values ('documents', $1), ('documents', $2)`,
      [`${alice}/cv.pdf`, `${bob}/cv.pdf`],
    );
    const r = await asUser(db, alice, () => db.query<{ name: string }>(`select name from storage.objects`));
    expect(r.rows.map((row) => row.name)).toEqual([`${alice}/cv.pdf`]);
  });
});

describe("applications and events", () => {
  it("enforces the status set for each workflow", async () => {
    await expect(
      asUser(db, alice, () =>
        db.query(`insert into public.applications (user_id, kind, title, status) values ($1, 'employment', 'Job', 'awarded')`, [alice]),
      ),
    ).rejects.toThrow(/application_status_valid/);
    await asUser(db, alice, () =>
      db.query(`insert into public.applications (user_id, kind, title, status) values ($1, 'freelance', 'Gig', 'awarded')`, [alice]),
    );
  });

  it("logs creation and status changes, and events cannot be edited", async () => {
    const appId = await asUser(db, alice, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.applications (user_id, kind, title, status) values ($1, 'employment', 'Designer', 'preparing') returning id`,
        [alice],
      );
      const id = r.rows[0]!.id;
      await db.query(`update public.applications set status = 'applied' where id = $1`, [id]);
      return id;
    });
    const events = await asUser(db, alice, () =>
      db.query<{ event_type: string; to_status: string }>(
        `select event_type, to_status from public.application_events where application_id = $1 order by created_at, event_type`,
        [appId],
      ),
    );
    expect(events.rows.map((e) => e.to_status).sort()).toEqual(["applied", "preparing"]);
    await expect(db.query(`update public.application_events set title = 'x' where application_id = $1`, [appId])).rejects.toThrow(
      /append-only/,
    );
    const deleted = await asUser(db, alice, () =>
      db.query(`delete from public.application_events where application_id = $1`, [appId]),
    );
    expect(deleted.affectedRows ?? 0).toBe(0);
  });

  it("refuses manual events on another user's application", async () => {
    const appId = await asUser(db, alice, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.applications (user_id, kind, title, status) values ($1, 'employment', 'PM', 'applied') returning id`,
        [alice],
      );
      return r.rows[0]!.id;
    });
    await expect(
      asUser(db, bob, () =>
        db.query(
          `insert into public.application_events (application_id, user_id, event_type, title) values ($1, $2, 'note', 'x')`,
          [appId, bob],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("profile", () => {
  it("lets users add to the shared skill list without duplicates", async () => {
    await asUser(db, alice, async () => {
      await db.query(`insert into public.skills (name, normalized_name) values ('React', 'react') on conflict (normalized_name) do nothing`);
      await db.query(`insert into public.skills (name, normalized_name) values ('REACT', 'react') on conflict (normalized_name) do nothing`);
    });
    const r = await db.query<{ n: number }>(`select count(*)::int as n from public.skills where normalized_name = 'react'`);
    expect(r.rows[0]!.n).toBe(1);
  });

  it("refuses skill names that aren't normalised", async () => {
    await expect(
      asUser(db, bob, () => db.query(`insert into public.skills (name, normalized_name) values ('Vue', ' Vue')`)),
    ).rejects.toThrow(/row-level security/);
  });

  it("allows only one default profile version per user", async () => {
    await asUser(db, alice, () =>
      db.query(`insert into public.profile_variants (user_id, name, is_default) values ($1, 'A', true)`, [alice]),
    );
    await expect(
      asUser(db, alice, () => db.query(`insert into public.profile_variants (user_id, name, is_default) values ($1, 'B', true)`, [alice])),
    ).rejects.toThrow(/duplicate key/);
    // Another user can have their own default.
    await asUser(db, bob, () => db.query(`insert into public.profile_variants (user_id, name, is_default) values ($1, 'A', true)`, [bob]));
  });

  it("rejects an experience whose end date is before its start", async () => {
    await expect(
      asUser(db, alice, () =>
        db.query(
          `insert into public.work_experiences (user_id, organisation, job_title, start_date, end_date) values ($1, 'X', 'Y', '2024-01-01', '2023-01-01')`,
          [alice],
        ),
      ),
    ).rejects.toThrow(/work_dates_valid/);
  });

  it("lets users store profile photos only in their own folder", async () => {
    await asUser(db, alice, () => db.query(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${alice}/photo.png`]));
    await expect(
      asUser(db, alice, () => db.query(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${bob}/photo.png`])),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("pipelines", () => {
  it("keeps collections, communications and saved items private and consistent", async () => {
    const opp = await insertOpportunity();
    const collection = await asUser(db, alice, async () => {
      const c = await db.query<{ id: string }>(`insert into public.opportunity_collections (user_id, name) values ($1, 'UK roles') returning id`, [alice]);
      return c.rows[0]!.id;
    });
    // Bob can't file his saved item into Alice's collection.
    await expect(
      asUser(db, bob, () => db.query(`insert into public.saved_opportunities (user_id, opportunity_id, collection_id) values ($1, $2, $3)`, [bob, opp, collection])),
    ).rejects.toThrow(/row-level security/);
    // Alice can, and deleting the collection keeps the saved item.
    await asUser(db, alice, async () => {
      await db.query(`insert into public.saved_opportunities (user_id, opportunity_id, collection_id) values ($1, $2, $3)`, [alice, opp, collection]);
      await db.query(`delete from public.opportunity_collections where id = $1`, [collection]);
    });
    const r = await db.query<{ collection_id: string | null }>(`select collection_id from public.saved_opportunities where user_id = $1 and opportunity_id = $2`, [alice, opp]);
    expect(r.rows[0]!.collection_id).toBeNull();
  });

  it("lets users log messages only on their own records", async () => {
    const appId = await asUser(db, alice, async () => {
      const a = await db.query<{ id: string }>(`insert into public.applications (user_id, kind, title, status) values ($1, 'freelance', 'Logo', 'evaluating') returning id`, [alice]);
      await db.query(`insert into public.communication_records (user_id, application_id, direction, channel, subject) values ($1, $2, 'inbound', 'email', 'Hi')`, [alice, a.rows[0]!.id]);
      return a.rows[0]!.id;
    });
    const seen = await asUser(db, bob, () => db.query(`select * from public.communication_records where application_id = $1`, [appId]));
    expect(seen.rows).toHaveLength(0);
  });

  it("hides soft-deleted records but keeps their history", async () => {
    const appId = await asUser(db, alice, async () => {
      const a = await db.query<{ id: string }>(`insert into public.applications (user_id, kind, title, status) values ($1, 'employment', 'Temp', 'applied') returning id`, [alice]);
      await db.query(`update public.applications set deleted_at = now() where id = $1`, [a.rows[0]!.id]);
      return a.rows[0]!.id;
    });
    const events = await db.query(`select 1 from public.application_events where application_id = $1`, [appId]);
    expect(events.rows.length).toBeGreaterThan(0);
  });

  it("stores interview details as JSON on the record", async () => {
    await asUser(db, alice, async () => {
      const a = await db.query<{ id: string }>(
        `insert into public.applications (user_id, kind, title, status, interview_details) values ($1, 'employment', 'Dev', 'interview', '[{"at":"2026-12-20T13:00:00Z","kind":"Final"}]') returning id`,
        [alice],
      );
      const r = await db.query<{ n: number }>(`select jsonb_array_length(interview_details) as n from public.applications where id = $1`, [a.rows[0]!.id]);
      expect(r.rows[0]!.n).toBe(1);
    });
  });
});

describe("account deletion", () => {
  it("removes all of a user's data when the auth user is deleted", async () => {
    const carol = await createAuthUser(db, "carol@example.com");
    await asUser(db, carol, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.applications (user_id, kind, title, status) values ($1, 'freelance', 'Site', 'evaluating') returning id`,
        [carol],
      );
      await db.query(`insert into public.reminders (user_id, application_id, title, due_at) values ($1, $2, 'Chase', now())`, [
        carol,
        r.rows[0]!.id,
      ]);
    });
    await db.query(`insert into public.audit_logs (actor_id, action) values ($1, 'account.delete_requested')`, [carol]);
    await db.query(`delete from auth.users where id = $1`, [carol]);
    const r = await db.query<{ n: number }>(
      `select (select count(*) from public.users where id = $1)
            + (select count(*) from public.applications where user_id = $1)
            + (select count(*) from public.reminders where user_id = $1) as n`,
      [carol],
    );
    expect(Number(r.rows[0]!.n)).toBe(0);
    const audit = await db.query(`select 1 from public.audit_logs where actor_id = $1`, [carol]);
    expect(audit.rows).toHaveLength(1);
  });
});
