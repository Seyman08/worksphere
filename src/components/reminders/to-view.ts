import { REMINDER_KINDS, type ReminderKind } from "@/lib/validation/reminders";
import type { ReminderView } from "./reminder-item";

type Row = {
  id: string;
  title: string;
  notes: string | null;
  kind: string;
  origin: "manual" | "auto";
  due_at: string;
  snoozed_until: string | null;
  completed_at: string | null;
  application: { id: string; kind: "employment" | "freelance"; title: string } | null;
};

export function toReminderView(r: Row, now = Date.now(), withLink = true): ReminderView {
  const due = r.snoozed_until && Date.parse(r.snoozed_until) > Date.parse(r.due_at) ? r.snoozed_until : r.due_at;
  return {
    id: r.id,
    title: r.title,
    notes: r.notes,
    kindLabel: REMINDER_KINDS[r.kind as ReminderKind] ?? "Reminder",
    origin: r.origin,
    due,
    done: Boolean(r.completed_at),
    overdue: Date.parse(due) < now,
    link:
      withLink && r.application
        ? { href: `/${r.application.kind === "freelance" ? "freelance" : "applications"}/${r.application.id}`, label: r.application.title }
        : null,
  };
}

/** Groups by when they're due, in the viewer's day (server uses UTC). */
export function groupReminders(views: ReminderView[], now = new Date()) {
  const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).getTime();
  const endOfWeek = endOfToday + 6 * 86_400_000;
  const groups = { overdue: [] as ReminderView[], today: [] as ReminderView[], week: [] as ReminderView[], later: [] as ReminderView[] };
  for (const v of views) {
    const t = Date.parse(v.due);
    if (t < now.getTime()) groups.overdue.push(v);
    else if (t < endOfToday) groups.today.push(v);
    else if (t < endOfWeek) groups.week.push(v);
    else groups.later.push(v);
  }
  return groups;
}
