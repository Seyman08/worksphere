import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { userId: string; title: string; lines: string[] }[] = [];
const updates: Record<string, unknown>[] = [];
let matches: Record<string, { id: string; title: string; organisation_name: string; match: { score: number } }[]> = {};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/entitlements", () => ({ userHasFeature: async (_: unknown, _u: string, f: string) => f === "telegram" }));
vi.mock("@/server/discovery", () => ({ bestMatches: async (userId: string) => ({ rows: matches[userId] ?? [], profileIsEmpty: false, roles: [] }) }));
vi.mock("@/server/apply-pack", () => ({ packSize: (f: { email_integrations?: boolean }) => (f.email_integrations ? 10 : 5) }));
vi.mock("@/server/telegram/send", () => ({
  telegramConfigured: () => true,
  notifyTelegram: async (_: unknown, userId: string, n: { title: string; lines: string[] }) => {
    sent.push({ userId, title: n.title, lines: n.lines });
    return true;
  },
}));

const { sendMorningPacks } = await import("@/server/apply-pack-ping");

/** A tiny stand-in for the database client. */
function fakeDb(links: Record<string, unknown>[], tracked: Record<string, string[]>) {
  return {
    from(table: string) {
      const q: Record<string, unknown> = {};
      let userFilter = "";
      const chain = {
        select: () => chain,
        eq: (col: string, val: string) => {
          if (col === "user_id") userFilter = val;
          return chain;
        },
        is: () => chain,
        not: () => chain,
        order: () => chain,
        limit: async () => (table === "telegram_links" ? { data: links } : { data: (tracked[userFilter] ?? []).map((id) => ({ opportunity_id: id })) }),
        update: (row: Record<string, unknown>) => {
          updates.push(row);
          return { eq: async () => ({}) };
        },
      };
      void q;
      return chain;
    },
  } as never;
}

const job = (id: string, title: string) => ({ id, title, organisation_name: "Kuda", match: { score: 88 } });

beforeEach(() => {
  sent.length = 0;
  updates.length = 0;
});

describe("morning Apply Pack message", () => {
  it("sends new matches, leaving out tracked jobs and yesterday's", async () => {
    matches = { u1: [job("a", "Data Analyst"), job("b", "Growth Manager"), job("c", "Product Manager")] };
    const r = await sendMorningPacks(fakeDb([{ user_id: "u1", last_pack_ids: ["b"], last_pack_at: "2000-01-01T07:00:00Z" }], { u1: ["a"] }), () => {});
    expect(r).toEqual({ checked: 1, sent: 1 });
    expect(sent[0]!.title).toContain("1 job picked for you today");
    expect(sent[0]!.lines).toEqual(["• Product Manager at Kuda (88% match)"]);
    expect(updates[0]).toMatchObject({ last_pack_ids: ["c"] });
  });

  it("sends nothing when there's nothing new, or it already went today", async () => {
    matches = { u1: [job("a", "Data Analyst")], u2: [job("z", "Designer")] };
    const today = new Date().toISOString();
    const r = await sendMorningPacks(
      fakeDb(
        [
          { user_id: "u1", last_pack_ids: ["a"], last_pack_at: null },
          { user_id: "u2", last_pack_ids: [], last_pack_at: today },
        ],
        {},
      ),
      () => {},
    );
    expect(r.sent).toBe(0);
    expect(sent).toEqual([]);
  });
});
