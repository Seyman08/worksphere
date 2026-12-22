/** Shared configuration for the employment and freelance pipelines. */

export type PipelineKind = "employment" | "freelance";

export const FREELANCE_CATEGORIES = ["freelance", "gig", "consulting"];
/** Which tracker a listing goes in. Plain function, usable on the server and in the browser. */
export const kindForCategory = (category: string): PipelineKind => (FREELANCE_CATEGORIES.includes(category) ? "freelance" : "employment");

type StatusDef = { value: string; label: string; tone: "neutral" | "active" | "progress" | "success" | "danger" | "muted"; closed?: boolean };

export const STATUSES: Record<PipelineKind, StatusDef[]> = {
  employment: [
    { value: "saved", label: "Saved", tone: "neutral" },
    { value: "preparing", label: "Preparing", tone: "active" },
    { value: "applied", label: "Applied", tone: "progress" },
    { value: "assessment", label: "Assessment", tone: "progress" },
    { value: "interview", label: "Interview", tone: "progress" },
    { value: "offer", label: "Offer", tone: "success", closed: true },
    { value: "rejected", label: "Rejected", tone: "danger", closed: true },
    { value: "withdrawn", label: "Withdrawn", tone: "muted", closed: true },
    { value: "no_response", label: "No response", tone: "muted", closed: true },
  ],
  freelance: [
    { value: "saved", label: "Saved", tone: "neutral" },
    { value: "evaluating", label: "Evaluating", tone: "active" },
    { value: "proposal_drafting", label: "Drafting proposal", tone: "active" },
    { value: "proposal_submitted", label: "Proposal sent", tone: "progress" },
    { value: "client_engaged", label: "Client engaged", tone: "progress" },
    { value: "discussion", label: "Discussion", tone: "progress" },
    { value: "negotiation", label: "Negotiation", tone: "progress" },
    { value: "awarded", label: "Awarded", tone: "success", closed: true },
    { value: "declined", label: "Declined", tone: "danger", closed: true },
    { value: "withdrawn", label: "Withdrawn", tone: "muted", closed: true },
    { value: "no_response", label: "No response", tone: "muted", closed: true },
  ],
};

export const KIND_META: Record<PipelineKind, { base: string; title: string; noun: string; nounPlural: string; newLabel: string }> = {
  employment: { base: "/applications", title: "My Applications", noun: "application", nounPlural: "applications", newLabel: "Add application" },
  freelance: { base: "/freelance", title: "Freelance Projects", noun: "project", nounPlural: "projects", newLabel: "Add project" },
};

export const TONE_CLASSES: Record<StatusDef["tone"], string> = {
  neutral: "bg-muted text-ink-soft",
  active: "bg-brand-50 text-brand-700",
  progress: "bg-warning-50 text-warning-900",
  success: "bg-success-50 text-success-900",
  danger: "bg-danger-50 text-danger-900",
  muted: "bg-muted text-ink-faint",
};

export function statusDef(kind: PipelineKind, status: string): StatusDef {
  return STATUSES[kind].find((s) => s.value === status) ?? { value: status, label: status, tone: "neutral" };
}

export function isClosed(kind: PipelineKind, status: string): boolean {
  return Boolean(statusDef(kind, status).closed);
}

export function closedStatuses(kind: PipelineKind): string[] {
  return STATUSES[kind].filter((s) => s.closed).map((s) => s.value);
}

export function isValidStatus(kind: PipelineKind, status: string): boolean {
  return STATUSES[kind].some((s) => s.value === status);
}

/** Event types users can log by hand on the timeline. */
export const MANUAL_EVENTS: Record<PipelineKind, { value: string; label: string }[]> = {
  employment: [
    { value: "application_submitted", label: "Application submitted" },
    { value: "assessment_received", label: "Assessment received" },
    { value: "assessment_completed", label: "Assessment completed" },
    { value: "interview_scheduled", label: "Interview scheduled" },
    { value: "interview_completed", label: "Interview completed" },
    { value: "follow_up_sent", label: "Follow-up sent" },
    { value: "offer_received", label: "Offer received" },
    { value: "rejection_received", label: "Rejection received" },
    { value: "note", label: "Note" },
  ],
  freelance: [
    { value: "proposal_submitted", label: "Proposal submitted" },
    { value: "client_replied", label: "Client replied" },
    { value: "call_held", label: "Call or meeting held" },
    { value: "negotiation", label: "Negotiation update" },
    { value: "follow_up_sent", label: "Follow-up sent" },
    { value: "project_awarded", label: "Project awarded" },
    { value: "project_declined", label: "Project declined" },
    { value: "note", label: "Note" },
  ],
};

export type Interview = { at: string; kind: string; location?: string | null; notes?: string | null };

export type CalendarItem = { id: string; recordId: string; title: string; date: string; label: string; tone: "deadline" | "interview" | "followup" | "milestone" };

type CalendarSource = {
  id: string;
  title: string;
  organisation_name: string | null;
  applied_at: string | null;
  follow_up_at: string | null;
  proposal_submitted_at: string | null;
  interview_details: Interview[] | null;
  deadline_at?: string | null;
};

/** Everything dated on a record, as calendar entries. */
export function calendarItems(records: CalendarSource[]): CalendarItem[] {
  const out: CalendarItem[] = [];
  for (const r of records) {
    const name = r.organisation_name ? `${r.title} · ${r.organisation_name}` : r.title;
    const push = (date: string | null | undefined, label: string, tone: CalendarItem["tone"], suffix: string) => {
      if (date && !Number.isNaN(Date.parse(date))) out.push({ id: `${r.id}:${suffix}`, recordId: r.id, title: name, date, label, tone });
    };
    push(r.applied_at, "Applied", "milestone", "applied");
    push(r.proposal_submitted_at, "Proposal sent", "milestone", "proposal");
    push(r.follow_up_at, "Follow up", "followup", "follow");
    push(r.deadline_at, "Deadline", "deadline", "deadline");
    (r.interview_details ?? []).forEach((iv, i) => push(iv.at, iv.kind || "Interview", "interview", `iv${i}`));
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Weeks (Mon–Sun) covering a month, as ISO date strings (YYYY-MM-DD). */
export function monthGrid(year: number, month: number): string[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  const cursor = new Date(start);
  do {
    const week: string[] = [];
    for (let d = 0; d < 7; d++) {
      week.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  } while (cursor.getUTCMonth() === month - 1);
  return weeks;
}
