import { describe, expect, it } from "vitest";
import { createMigratedDb } from "./harness";

describe("Nigerian company boards", () => {
  it("adds the checked boards, with Moniepoint on Greenhouse's EU servers", async () => {
    const db = await createMigratedDb();
    const { rows } = await db.query<{ key: string; list: { id: string; region?: string }[] }>(
      `select key, coalesce(config->'boards', config->'accounts', config->'companies') as list
         from public.opportunity_sources where key in ('greenhouse', 'workable', 'smartrecruiters')`,
    );
    const by = Object.fromEntries(rows.map((r) => [r.key, r.list]));
    const gh = by.greenhouse!;
    expect(gh.filter((b) => b.id === "moniepoint")).toEqual([{ id: "moniepoint", region: "eu", name: "Moniepoint" }]);
    expect(gh.map((b) => b.id)).toEqual(expect.arrayContaining(["alxafrica", "newglobesandbox", "jumia", "pawapay"]));
    expect(by.workable!.map((b) => b.id)).toEqual(expect.arrayContaining(["renmoney", "fairmoney", "kuda"]));
    expect(by.workable!.filter((b) => b.id === "kuda")).toHaveLength(1);
    expect(by.smartrecruiters!.map((b) => b.id)).toContain("PalmPay");
  });

  it("finds boards on Greenhouse's EU servers in job links", async () => {
    const db = await createMigratedDb();
    const { rows } = await db.query<{ src: string }>(
      `select pg_get_functiondef('public.discover_ats_boards(timestamptz)'::regprocedure) as src`,
    );
    expect(rows[0]!.src).toContain("greenhouse-eu");
  });
});
