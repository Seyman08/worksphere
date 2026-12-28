import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "keeper@example.com");
  await db.query(`insert into public.opportunities (category, title, dedupe_key, status) values
    ('employment', 'Closed long ago, nobody used it', 'old', 'expired'),
    ('employment', 'Closed long ago, but saved', 'saved', 'expired'),
    ('employment', 'Closed yesterday', 'recent', 'expired'),
    ('employment', 'Still open', 'open', 'active')`);
  // Make the closed ones old (triggers may touch updated_at, so set it last).
  // An open job is never older than 3 weeks now, so it stays recent.
  await db.query(`update public.opportunities set discovered_at = now() - interval '40 days' where dedupe_key in ('old', 'saved')`);
  await db.query(`update public.opportunities set open_proof_until = now() + interval '1 day' where dedupe_key = 'open'`);
  await db.exec(`set session_replication_role = replica`);
  await db.query(`update public.opportunities set updated_at = now() - interval '30 days' where dedupe_key in ('old', 'saved', 'open')`);
  await db.exec(`set session_replication_role = origin`);
  await db.query(`insert into public.saved_opportunities (user_id, opportunity_id) select $1, id from public.opportunities where dedupe_key = 'saved'`, [user]);
});
afterAll(async () => db?.close());

describe("database clean-up", () => {
  it("removes only old closed jobs that nobody used", async () => {
    const r = await db.query<{ result: { jobs: number } }>(`select public.prune_old_data() as result`);
    expect(r.rows[0]!.result.jobs).toBe(1);
    const left = await db.query<{ dedupe_key: string }>(`select dedupe_key from public.opportunities order by dedupe_key`);
    expect(left.rows.map((x) => x.dedupe_key)).toEqual(["open", "recent", "saved"]);
  });
});
