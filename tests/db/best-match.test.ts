import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let me: string;
beforeAll(async () => {
  db = await createMigratedDb();
  me = await createAuthUser(db, "dev@example.com");
  await db.query(`insert into public.opportunities (category, title, description, dedupe_key, status, published_at) values
    ('employment', 'Senior WordPress Developer', 'Build custom themes and plugins in PHP.', 'w1', 'active', now() - interval '18 days'),
    ('employment', 'Barista', 'Make great coffee.', 'w2', 'active', now()),
    ('freelance', 'Fix my WooCommerce shop', 'Small PHP fixes on a WordPress site.', 'w3', 'active', now() - interval '3 days')`);
  await db.query(`update public.opportunities set liveness_result = 'open', liveness_checked_at = now()`);
});
afterAll(async () => db?.close());

it("finds listings by role phrases or skills, whatever their age (while still open)", async () => {
  const rows = await asUser(db, me, async () =>
    (await db.query<{ r: { title: string } }>(`select r from public.search_opportunities(p_query => '"wordpress developer" or php or wordpress', p_sort => 'relevance', p_limit => 50) r`)).rows,
  );
  expect(rows.map((x) => x.r.title).sort()).toEqual(["Fix my WooCommerce shop", "Senior WordPress Developer"]);
});
