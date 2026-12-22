import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createMigratedDb } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createMigratedDb();
  await db.query(`insert into public.opportunities (category, title, dedupe_key, status, original_url, apply_url, description) values
    ('employment', 'A', 'a', 'active', 'https://www.adzuna.co.uk/x', 'https://boards.greenhouse.io/acmeco/jobs/123', null),
    ('employment', 'B', 'b', 'active', 'https://remoteok.com/1', 'https://remoteok.com/1', 'Apply at https://jobs.lever.co/brightco/abc or https://apply.workable.com/wk-co/j/ZZ/'),
    ('employment', 'C', 'c', 'active', 'https://x.com', 'https://job-boards.greenhouse.io/acmeco/jobs/9', 'see https://jobs.ashbyhq.com/NovaAI/123 and https://boards.greenhouse.io/embed/job_app?for=embedco'),
    ('employment', 'D', 'd', 'active', 'https://apply.workable.com/api/v1/x', null, null),
    ('employment', 'E', 'e', 'active', 'https://x.com', 'https://bunq.recruitee.com/o/dev', 'or https://koro.jobs.personio.de/job/1 and https://rhynocare.breezy.hr/p/abc and https://www.breezy.hr/')`);
});
afterAll(async () => db?.close());

describe("finding company job boards in links we already have", () => {
  it("finds each board once, most-seen first, ignoring non-board paths", async () => {
    const r = await db.query<{ ats: string; board: string; seen: number }>(`select * from public.discover_ats_boards()`);
    const got = r.rows.map((x) => `${x.ats}:${x.board}`);
    expect(got[0]).toBe("greenhouse:acmeco");
    expect(got.sort()).toEqual(["ashby:NovaAI", "breezy:rhynocare", "greenhouse:acmeco", "greenhouse:embedco", "lever:brightco", "personio:koro", "recruitee:bunq", "workable:wk-co"].sort());
  });
  it("only the server can run it", async () => {
    const r = await db.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.discover_ats_boards(timestamptz)', 'execute') as ok`);
    expect(r.rows[0]!.ok).toBe(false);
  });
});
