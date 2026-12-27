import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let me: string;

beforeAll(async () => {
  db = await createMigratedDb();
  me = await createAuthUser(db, "rank@example.com");
  await db.query(`insert into public.opportunities (category, title, description, dedupe_key, status, liveness_result, liveness_checked_at, published_at) values
    ('employment', 'Sales Assistant', 'Support the marketing team now and then.', 'mentions', 'active', 'open', now(), now()),
    ('employment', 'Marketing Manager', 'Lead campaigns.', 'title', 'active', 'open', now(), now() - interval '3 days'),
    ('employment', 'Accountant', 'Numbers.', 'none', 'active', 'open', now(), now())`);
});
afterAll(async () => db?.close());

describe("relevance ranks by job title", () => {
  it("puts a job with the words in its title first; description matches still count", async () => {
    const rows = await asUser(db, me, async () =>
      (await db.query<{ r: { title: string } }>(`select r from public.search_opportunities(p_query => 'marketing', p_sort => 'relevance') r`)).rows.map((x) => x.r.title),
    );
    expect(rows).toEqual(["Marketing Manager", "Sales Assistant"]);
  });
});
