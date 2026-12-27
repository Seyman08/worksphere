import { describe, expect, it } from "vitest";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

describe("limits against abuse", () => {
  it("allows up to the limit, then refuses until the window resets", async () => {
    const db = await createMigratedDb();
    const take = async () => (await db.query<{ ok: boolean }>(`select public.take_rate_limit('ai:u1', 3, 600) as ok`)).rows[0]!.ok;
    expect([await take(), await take(), await take(), await take()]).toEqual([true, true, true, false]);
    // Someone else has their own count.
    expect((await db.query<{ ok: boolean }>(`select public.take_rate_limit('ai:u2', 3, 600) as ok`)).rows[0]!.ok).toBe(true);
    // Window over: counting starts again.
    await db.query(`update public.rate_limits set window_start = now() - interval '11 minutes' where key = 'ai:u1'`);
    expect(await take()).toBe(true);
  });

  it("can't be used or read by members", async () => {
    const db = await createMigratedDb();
    const u = await createAuthUser(db, "x@example.com");
    await expect(asUser(db, u, () => db.query(`select public.take_rate_limit('ai:x', 1, 60)`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u, () => db.query(`select * from public.rate_limits`))).rejects.toThrow(/permission denied/);
  });
});
