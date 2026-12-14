import { describe, expect, it } from "vitest";
import { computeInsights, type InsightEvent, type InsightRecord } from "@/lib/insights";
import { assessListing, type RiskInput } from "@/lib/risk";
import { buildDigest } from "@/server/reminders/email";
import { groupReminders, toReminderView } from "@/components/reminders/to-view";

const longText = "We are hiring a marketing assistant to support campaigns across social channels. ".repeat(4);
const base: RiskInput = { title: "Marketing Assistant", description: longText, organisationName: "Acme Ltd", sourceKind: "public_api", sourceName: "Reed", isUserSubmitted: false, openReports: 0 };

describe("listing checks", () => {
  it("flags fees, with the words that triggered it", () => {
    const r = assessListing({ ...base, description: `${longText} Successful applicants must pay a registration fee of £50 before training.` });
    expect(r.status).toBe("potential_risk");
    const fee = r.signals.find((s) => s.severity === "high");
    expect(fee?.evidence).toMatch(/registration fee/);
  });
  it("flags crypto, WhatsApp-only contact and bank details", () => {
    expect(assessListing({ ...base, description: `${longText} Salary paid in USDT.` }).status).toBe("potential_risk");
    expect(assessListing({ ...base, description: `${longText} Send your bank details to start.` }).status).toBe("potential_risk");
    const wa = assessListing({ ...base, description: `${longText} Contact us on WhatsApp to apply.` });
    expect(wa.signals.some((s) => s.severity === "medium")).toBe(true);
    expect(wa.status).toBe("information_available"); // one medium alone isn't enough
  });
  it("needs two medium signals for a warning status", () => {
    const r = assessListing({ ...base, description: `${longText} Contact us on WhatsApp. Email hr.acme@gmail.com` });
    expect(r.status).toBe("potential_risk");
  });
  it("counts reports from other users", () => {
    expect(assessListing({ ...base, openReports: 1 }).signals[0]?.text).toMatch(/1 person has reported/);
    expect(assessListing({ ...base, openReports: 3 }).status).toBe("potential_risk");
  });
  it("gives 'good signs' only for clean listings from the employer's own careers page", () => {
    expect(assessListing({ ...base, sourceKind: "ats_board", sourceName: "Greenhouse" }).status).toBe("strong_legitimacy");
    expect(assessListing({ ...base, sourceKind: "ats_board", organisationName: null }).status).not.toBe("strong_legitimacy");
    expect(assessListing({ ...base, title: "x", description: "short", organisationName: null, sourceKind: null }).status).toBe("verification_incomplete");
  });
  it("never calls a listing safe or verified", () => {
    for (const r of [assessListing(base), assessListing({ ...base, sourceKind: "ats_board" })]) {
      expect(`${r.label} ${r.summary}`).not.toMatch(/\b(safe|verified|legitimate)\b/i);
    }
  });
  it("reports client facts as the platform states them", () => {
    const r = assessListing({ ...base, client: { payment_verified: false, identity_verified: null, hires_count: 4, total_spent: 1200, total_spent_currency: "USD", review_count: null, average_rating: null } });
    expect(r.signals.map((s) => s.text).join(" ")).toMatch(/not verified[\s\S]*hired 4 times[\s\S]*USD 1,200/);
  });
});

const day = (n: number) => new Date(Date.UTC(2026, 11, 14) - n * 86_400_000).toISOString();
const rec = (o: Partial<InsightRecord> & { id: string }): InsightRecord => ({
  kind: "employment", status: "applied", title: o.id, organisation_name: "Org", created_at: day(30), applied_at: null,
  proposal_submitted_at: null, follow_up_at: null, actual_revenue: null, budget_currency: null, source: "Reed", ...o,
});

describe("insights", () => {
  const now = new Date(Date.UTC(2026, 11, 14, 12));
  const records = [
    rec({ id: "a", status: "interview", applied_at: day(20) }),
    rec({ id: "b", status: "rejected", applied_at: day(10) }),
    rec({ id: "c", status: "applied", applied_at: day(18) }),
    rec({ id: "d", status: "saved" }),
    rec({ id: "f1", kind: "freelance", status: "awarded", proposal_submitted_at: day(9), actual_revenue: 500, budget_currency: "GBP", source: "Added by you" }),
    rec({ id: "f2", kind: "freelance", status: "declined", proposal_submitted_at: day(8), source: "Added by you" }),
  ];
  const events: InsightEvent[] = [
    { application_id: "a", from_status: "applied", to_status: "interview", occurred_at: day(14) },
    { application_id: "b", from_status: "applied", to_status: "rejected", occurred_at: day(6) },
    // Went through interview then back: still counts as having reached it.
    { application_id: "c", from_status: "applied", to_status: "assessment", occurred_at: day(17) },
    { application_id: "c", from_status: "assessment", to_status: "applied", occurred_at: day(16) },
  ];
  const i = computeInsights(records, events, now);

  it("works out response and interview rates from history", () => {
    expect(i.employment).toMatchObject({ total: 4, submitted: 3, heardBack: 3, responseRate: 100, interviews: 2, interviewRate: 67, offers: 0 });
    expect(i.employment.medianDaysToResponse).toBe(4);
  });
  it("works out freelance win rate and revenue", () => {
    expect(i.freelance).toMatchObject({ submitted: 2, won: 1, decided: 2, winRate: 50, revenue: [{ currency: "GBP", amount: 500 }] });
  });
  it("groups by source and week", () => {
    expect(i.sources.find((s) => s.name === "Reed")).toMatchObject({ submitted: 3, heard: 3, rate: 100 });
    expect(i.weeks).toHaveLength(12);
    expect(i.weeks.reduce((n, w) => n + w.submitted, 0)).toBe(5);
  });
  it("suggests follow-ups for old applications with nothing scheduled", () => {
    expect(i.waiting.map((w) => w.id)).toEqual(["c"]);
    const withDate = computeInsights([rec({ id: "c", applied_at: day(18), follow_up_at: day(-2) })], [], now);
    expect(withDate.waiting).toEqual([]);
  });
  it("handles an empty pipeline", () => {
    const e = computeInsights([], [], now);
    expect(e.employment.responseRate).toBeNull();
    expect(e.freelance.winRate).toBeNull();
  });
});

describe("reminders", () => {
  it("builds an email digest with escaped content and links", () => {
    const d = buildDigest("Ada", [{ title: "Follow up <script>", notes: null, due_at: "2026-12-15T09:00:00Z", link_path: "/applications/1" }], "https://example.com/");
    expect(d.subject).toBe("Reminder: Follow up <script>");
    expect(d.html).not.toContain("<script>");
    expect(d.text).toContain("https://example.com/applications/1");
  });
  it("groups by due time and prefers the snooze time", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const mk = (id: string, due: string, snoozed: string | null = null) =>
      toReminderView({ id, title: id, notes: null, kind: "custom", origin: "manual", due_at: due, snoozed_until: snoozed, completed_at: null, application: null }, now.getTime());
    const g = groupReminders([mk("late", "2026-12-14T08:00:00Z"), mk("today", "2026-12-14T18:00:00Z"), mk("soon", "2026-12-17T09:00:00Z"), mk("later", "2027-01-20T09:00:00Z"), mk("snoozed", "2026-12-14T08:00:00Z", "2026-12-16T09:00:00Z")], now);
    expect(g.overdue.map((v) => v.id)).toEqual(["late"]);
    expect(g.today.map((v) => v.id)).toEqual(["today"]);
    expect(g.week.map((v) => v.id)).toEqual(["soon", "snoozed"]);
    expect(g.later.map((v) => v.id)).toEqual(["later"]);
  });
});
