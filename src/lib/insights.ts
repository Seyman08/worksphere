/**
 * Pipeline insights, computed from the user's own records and their
 * append-only status history. Pure functions so they can be tested.
 */

export type InsightRecord = {
  id: string;
  kind: "employment" | "freelance";
  status: string;
  title: string;
  organisation_name: string | null;
  created_at: string;
  applied_at: string | null;
  proposal_submitted_at: string | null;
  follow_up_at: string | null;
  actual_revenue: number | null;
  budget_currency: string | null;
  source: string; // source name, or "Added by you"
};
export type InsightEvent = { application_id: string; to_status: string | null; from_status: string | null; occurred_at: string };

const EMP_SUBMITTED = ["applied", "assessment", "interview", "offer", "rejected", "no_response"];
const EMP_HEARD = ["assessment", "interview", "offer", "rejected"];
const EMP_INTERVIEW = ["assessment", "interview", "offer"];
const FL_SUBMITTED = ["proposal_submitted", "client_engaged", "discussion", "negotiation", "awarded", "declined", "no_response"];
const FL_HEARD = ["client_engaged", "discussion", "negotiation", "awarded", "declined"];
const FL_DECIDED = ["awarded", "declined", "no_response"];

const DAY = 86_400_000;
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** Every status a record has been in, from its history plus its current status. */
function statusesReached(record: InsightRecord, events: InsightEvent[]): Set<string> {
  const set = new Set<string>([record.status]);
  for (const e of events) if (e.to_status) set.add(e.to_status);
  return set;
}

function firstAt(events: InsightEvent[], statuses: string[]): number | null {
  const times = events.filter((e) => e.to_status && statuses.includes(e.to_status)).map((e) => Date.parse(e.occurred_at));
  return times.length ? Math.min(...times) : null;
}

export type Insights = ReturnType<typeof computeInsights>;

export function computeInsights(records: InsightRecord[], events: InsightEvent[], now = new Date()) {
  const byRecord = new Map<string, InsightEvent[]>();
  for (const e of events) byRecord.set(e.application_id, [...(byRecord.get(e.application_id) ?? []), e]);

  const emp = records.filter((r) => r.kind === "employment");
  const fl = records.filter((r) => r.kind === "freelance");
  const reached = new Map(records.map((r) => [r.id, statusesReached(r, byRecord.get(r.id) ?? [])]));
  const has = (r: InsightRecord, list: string[]) => list.some((s) => reached.get(r.id)!.has(s));

  // Employment
  const empSubmitted = emp.filter((r) => has(r, EMP_SUBMITTED) || r.applied_at);
  const empHeard = empSubmitted.filter((r) => has(r, EMP_HEARD));
  const empInterviews = empSubmitted.filter((r) => has(r, EMP_INTERVIEW));
  const empOffers = emp.filter((r) => has(r, ["offer"]));
  const responseDays = empHeard
    .map((r) => {
      const ev = byRecord.get(r.id) ?? [];
      const start = r.applied_at ? Date.parse(r.applied_at) : firstAt(ev, ["applied"]);
      const heard = firstAt(ev, EMP_HEARD);
      return start !== null && heard !== null && heard >= start ? (heard - start) / DAY : null;
    })
    .filter((d): d is number => d !== null);

  // Freelance
  const flSubmitted = fl.filter((r) => has(r, FL_SUBMITTED) || r.proposal_submitted_at);
  const flHeard = flSubmitted.filter((r) => has(r, FL_HEARD));
  const flDecided = flSubmitted.filter((r) => FL_DECIDED.includes(r.status));
  const flWon = fl.filter((r) => r.status === "awarded");
  const revenue = new Map<string, number>();
  for (const r of fl) if (r.actual_revenue) revenue.set(r.budget_currency ?? "", (revenue.get(r.budget_currency ?? "") ?? 0) + Number(r.actual_revenue));

  // Weekly activity, last 12 weeks (weeks start on Monday, UTC).
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(monday.getTime() - (11 - i) * 7 * DAY);
    return { start: start.toISOString().slice(0, 10), added: 0, submitted: 0 };
  });
  const weekIndex = (iso: string | null) => {
    if (!iso) return -1;
    const t = Date.parse(iso);
    const first = Date.parse(`${weeks[0]!.start}T00:00:00Z`);
    const i = Math.floor((t - first) / (7 * DAY));
    return i >= 0 && i < 12 ? i : -1;
  };
  for (const r of records) {
    const a = weekIndex(r.created_at);
    if (a >= 0) weeks[a]!.added++;
    const sentAt = r.kind === "employment" ? (r.applied_at ?? (byRecord.get(r.id) ?? []).find((e) => e.to_status === "applied")?.occurred_at ?? null) : (r.proposal_submitted_at ?? (byRecord.get(r.id) ?? []).find((e) => e.to_status === "proposal_submitted")?.occurred_at ?? null);
    const s = weekIndex(sentAt);
    if (s >= 0) weeks[s]!.submitted++;
  }

  // Sources: where the things you applied to came from, and how often you heard back.
  const sources = new Map<string, { submitted: number; heard: number }>();
  for (const r of [...empSubmitted, ...flSubmitted]) {
    const row = sources.get(r.source) ?? { submitted: 0, heard: 0 };
    row.submitted++;
    if (has(r, r.kind === "employment" ? EMP_HEARD : FL_HEARD)) row.heard++;
    sources.set(r.source, row);
  }

  // Open items waiting 14+ days with nothing scheduled: suggest a follow-up.
  const waiting = [...emp.filter((r) => r.status === "applied"), ...fl.filter((r) => r.status === "proposal_submitted")]
    .map((r) => {
      const ev = byRecord.get(r.id) ?? [];
      const since = r.kind === "employment" ? (r.applied_at ? Date.parse(r.applied_at) : firstAt(ev, ["applied"])) : (r.proposal_submitted_at ? Date.parse(r.proposal_submitted_at) : firstAt(ev, ["proposal_submitted"]));
      return { r, days: since === null ? null : Math.floor((now.getTime() - since) / DAY) };
    })
    .filter(({ r, days }) => days !== null && days >= 14 && (!r.follow_up_at || Date.parse(r.follow_up_at) < now.getTime()))
    .sort((a, b) => b.days! - a.days!)
    .slice(0, 10)
    .map(({ r, days }) => ({ id: r.id, kind: r.kind, title: r.title, organisation: r.organisation_name, days: days! }));

  const countBy = (list: InsightRecord[]) => list.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});

  return {
    employment: {
      total: emp.length,
      submitted: empSubmitted.length,
      heardBack: empHeard.length,
      responseRate: pct(empHeard.length, empSubmitted.length),
      interviews: empInterviews.length,
      interviewRate: pct(empInterviews.length, empSubmitted.length),
      offers: empOffers.length,
      medianDaysToResponse: median(responseDays),
      byStatus: countBy(emp),
    },
    freelance: {
      total: fl.length,
      submitted: flSubmitted.length,
      replies: flHeard.length,
      replyRate: pct(flHeard.length, flSubmitted.length),
      won: flWon.length,
      winRate: pct(flWon.length, flDecided.length),
      decided: flDecided.length,
      revenue: [...revenue.entries()].map(([currency, amount]) => ({ currency, amount })),
      byStatus: countBy(fl),
    },
    weeks,
    sources: [...sources.entries()].map(([name, v]) => ({ name, ...v, rate: pct(v.heard, v.submitted) })).sort((a, b) => b.submitted - a.submitted),
    waiting,
  };
}
