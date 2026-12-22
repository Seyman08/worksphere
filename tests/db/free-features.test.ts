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
});
afterAll(async () => db?.close());

const q = <T,>(user: string, sql: string, params: unknown[] = []) => asUser(db, user, async () => (await db.query<T>(sql, params)).rows);

describe("invites", () => {
  it("gives a stable code, records who invited you once, and counts it", async () => {
    const code = (await q<{ code: string }>(a, `select public.my_referral_code() as code`))[0]!.code;
    expect(code).toMatch(/^[a-z0-9]{8}$/);
    expect((await q<{ code: string }>(a, `select public.my_referral_code() as code`))[0]!.code).toBe(code);
    expect((await q<{ ok: boolean }>(a, `select public.claim_referral($1) as ok`, [code]))[0]!.ok).toBe(false); // not yourself
    expect((await q<{ ok: boolean }>(b, `select public.claim_referral($1) as ok`, [code]))[0]!.ok).toBe(true);
    expect((await q<{ ok: boolean }>(b, `select public.claim_referral($1) as ok`, [code]))[0]!.ok).toBe(false); // only once
    expect((await q<{ invited: number; bonus_ai: number }>(a, `select * from public.my_referral_stats()`))[0]).toEqual({ invited: 1, bonus_ai: 10 });
  });
  it("people can't see each other's invites or edit them", async () => {
    expect(await q(b, `select * from public.referrals where user_id = $1`, [a])).toHaveLength(0);
    await expect(q(b, `update public.referrals set referred_by = null`)).rejects.toThrow();
  });
});

describe("Telegram links", () => {
  it("are private and can't be created by the person directly", async () => {
    await db.query(`insert into public.telegram_links (user_id, chat_id) values ($1, 111)`, [a]);
    expect(await q(b, `select * from public.telegram_links`)).toHaveLength(0);
    expect(await q(a, `select chat_id from public.telegram_links`)).toHaveLength(1);
    await expect(q(b, `insert into public.telegram_links (user_id, chat_id) values ($1, 222)`, [b])).rejects.toThrow();
    await expect(q(a, `select * from public.telegram_link_tokens`)).rejects.toThrow();
  });
});

describe("companies", () => {
  it("one key for name variants, and only proven-open public jobs are listed", async () => {
    expect((await db.query<{ k: string }>(`select public.company_key('Acme Ltd.') as k`)).rows[0]!.k).toBe("acme");
    expect((await db.query<{ k: string }>(`select public.company_key('ACME Limited') as k`)).rows[0]!.k).toBe("acme");
    await db.query(`insert into public.opportunities (category, title, dedupe_key, status, organisation_name, liveness_result, liveness_checked_at) values
      ('employment', 'Open role', 'c1', 'active', 'Acme Ltd', 'open', now()),
      ('employment', 'Unchecked role', 'c2', 'active', 'ACME', null, null)`);
    const rows = await q<{ title: string }>(b, `select title from public.company_jobs('acme')`);
    expect(rows.map((r) => r.title)).toEqual(["Open role"]);
  });
  it("following is private", async () => {
    await q(a, `insert into public.company_follows (user_id, company_key, company_name) values ($1, 'acme', 'Acme')`, [a]);
    expect(await q(b, `select * from public.company_follows`)).toHaveLength(0);
    await expect(q(b, `insert into public.company_follows (user_id, company_key, company_name) values ($1, 'acme', 'Acme')`, [a])).rejects.toThrow();
  });
});

describe("pick up where you left off", () => {
  it("drafts are private, and only safe in-app paths are kept", async () => {
    await q(a, `insert into public.drafts (user_id, key, path, title, data) values ($1, 'apply:x', '/discover/x/apply', 'Applying', '{"letter":"Dear"}')`, [a]);
    expect(await q(b, `select * from public.drafts`)).toHaveLength(0);
    expect((await q<{ data: { letter: string } }>(a, `select data from public.drafts`))[0]!.data.letter).toBe("Dear");
    await expect(q(a, `insert into public.drafts (user_id, key, path, title, data) values ($1, 'k2', 'https://evil.example', 'x', '{}')`, [a])).rejects.toThrow();
    await expect(q(b, `insert into public.drafts (user_id, key, path, title, data) values ($1, 'k3', '/x', 'x', '{}')`, [a])).rejects.toThrow();
  });
  it("apply clicks are private", async () => {
    const opp = (await db.query<{ id: string }>(`insert into public.opportunities (category, title, dedupe_key, status) values ('employment', 'Go', 'go1', 'active') returning id`)).rows[0]!.id;
    await q(a, `insert into public.outbound_applies (user_id, opportunity_id) values ($1, $2)`, [a, opp]);
    expect(await q(b, `select * from public.outbound_applies`)).toHaveLength(0);
    await expect(q(a, `update public.outbound_applies set answer = 'maybe'`)).rejects.toThrow();
  });
});
