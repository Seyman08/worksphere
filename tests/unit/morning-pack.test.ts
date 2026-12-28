import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { userId: string; title: string; lines: string[] }[] = [];
const updates: Record<string, unknown>[] = [];
let matches: Record<string, { id: string; title: string; organisation_name: string; match: { score: number }; best?: boolean }[]> = {};
let gaps: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/entitlements", () => ({ userHasFeature: async (_: unknown, _u: string, f: string) => f === "telegram" }));
vi.mock("@/server/discovery", () => ({ bestMatches: async (userId: string) => ({ rows: matches[userId] ?? [], profileIsEmpty: false, roles: [], skillGaps: gaps }) }));
vi.mock("@/server/apply-pack", () => ({ packSize: (f: { email_integrations?: boolean }) => (f.email_integrations ? 10 : 5) }));
vi.mock("@/server/telegram/send", () => ({
  telegramConfigured: () => true,
  notifyTelegram: async (_: unknown, userId: string, n: { title: string; lines: string[] }) => {
    sent.push({ userId, title: n.title, lines: n.lines });
    return true;
  },
}));

const { morningPackFor, sendMorningPacks } = await import("@/server/apply-pack-ping");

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

const job = (id: string, title: string, best = true) => ({ id, title, organisation_name: "Kuda", match: { score: best ? 88 : 72 }, best });

beforeEach(() => {
  sent.length = 0;
  updates.length = 0;
  gaps = [];
});

describe("morning Apply Pack message", () => {
  it("sends new matches, leaving out tracked jobs and yesterday's", async () => {
    matches = { u1: [job("a", "Data Analyst"), job("b", "Growth Manager"), job("c", "Product Manager")] };
    const r = await sendMorningPacks(fakeDb([{ user_id: "u1", last_pack_ids: ["b"], last_pack_at: "2000-01-01T07:00:00Z" }], { u1: ["a"] }), () => {});
    expect(r).toMatchObject({ people: 1, sent: 1 });
    expect(sent[0]!.title).toContain("1 job picked for you today");
    expect(sent[0]!.lines).toEqual(["• Product Manager at Kuda (88% match)"]);
    expect(updates[0]).toMatchObject({ last_pack_ids: ["c"] });
  });

  it("says when the jobs are only close matches", async () => {
    matches = { u1: [job("c", "WordPress Developer", false)] };
    await sendMorningPacks(fakeDb([{ user_id: "u1", last_pack_ids: [], last_pack_at: null }], {}), () => {});
    expect(sent[0]!.lines[0]).toContain("None ticked every box today");
    expect(sent[0]!.lines[1]).toContain("72% match, close");
  });

  it("when nothing ticks every box, sends a note with the skills jobs keep asking for, at most once a week", async () => {
    matches = { u1: [] };
    gaps = ["MySQL", "WooCommerce"];
    const r = await sendMorningPacks(fakeDb([{ user_id: "u1", last_pack_ids: [], last_pack_at: null, last_nudge_at: null }], {}), () => {});
    expect(r).toMatchObject({ nudged: 1 });
    expect(sent[0]!.title).toBe("No new job ticked every box for you today");
    expect(sent[0]!.lines.join(" ")).toContain("MySQL, WooCommerce");
    expect(updates[0]).toHaveProperty("last_nudge_at");

    sent.length = 0;
    const again = await sendMorningPacks(fakeDb([{ user_id: "u1", last_pack_ids: [], last_pack_at: null, last_nudge_at: new Date().toISOString() }], {}), () => {});
    expect(again).toMatchObject({ nudged: 0, nothing_new: 1 });
    expect(sent).toEqual([]);
  });

  it("a test always sends, even after today's message, and changes nothing", async () => {
    matches = { u1: [job("a", "Data Analyst")] };
    const out = await morningPackFor(fakeDb([], {}), { user_id: "u1", last_pack_ids: ["a"], last_pack_at: new Date().toISOString(), last_nudge_at: null }, { test: true });
    expect(out).toBe("sent");
    expect(sent[0]!.title).toMatch(/^Test: /);
    expect(updates).toEqual([]);
  });

  it("sends nothing when it already went today", async () => {
    matches = { u2: [job("z", "Designer")] };
    const today = new Date().toISOString();
    const r = await sendMorningPacks(
      fakeDb(
        [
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
