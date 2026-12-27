import { describe, expect, it } from "vitest";
import { createMigratedDb } from "./harness";

describe("Premium Telegram and Free limits", () => {
  it("gives Telegram to Pro and Premium only and tightens the Free plan", async () => {
    const db = await createMigratedDb();
    const { rows } = await db.query<{ code: string; telegram: boolean; apps: number; saved: number }>(
      `select code, (features->>'telegram')::boolean as telegram,
              (limits->>'active_applications')::int as apps, (limits->>'saved_opportunities')::int as saved
         from public.subscription_plans order by sort_order`,
    );
    expect(rows.map((r) => [r.code, r.telegram])).toEqual([["free", false], ["pro", true], ["premium", true]]);
    expect(rows[0]).toMatchObject({ apps: 10, saved: 20 });
    // Paid plans keep their limits.
    expect(rows[1]).toMatchObject({ apps: 500 });
    expect(rows[2]).toMatchObject({ apps: 5000 });
  });
});
