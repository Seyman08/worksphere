import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ReminderRow = {
  id: string;
  title: string;
  notes: string | null;
  kind: string;
  origin: "manual" | "auto";
  due_at: string;
  snoozed_until: string | null;
  completed_at: string | null;
  notified_at: string | null;
  application_id: string | null;
  saved_opportunity_id: string | null;
  application: { id: string; kind: "employment" | "freelance"; title: string; organisation_name: string | null } | null;
};

/** Turns due reminders into notifications for the signed-in user, then counts unread. */
export async function deliverAndCountUnread(): Promise<number> {
  const supabase = await createClient();
  const started = new Date(Date.now() - 1000).toISOString();
  const { data: delivered, error } = await supabase.rpc("deliver_my_due_reminders");
  if (error) console.error("[reminders] deliver", error.message);
  // They're looking at the app right now, so these don't need a push later.
  if (delivered) await supabase.from("notifications").update({ pushed_at: new Date().toISOString() }).is("pushed_at", null).gte("created_at", started);
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

export async function loadReminders(userId: string, opts: { applicationId?: string; includeDone?: boolean; limit?: number } = {}): Promise<ReminderRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("reminders")
    .select("id, title, notes, kind, origin, due_at, snoozed_until, completed_at, notified_at, application_id, saved_opportunity_id, application:applications(id, kind, title, organisation_name)")
    .eq("user_id", userId);
  if (opts.applicationId) q = q.eq("application_id", opts.applicationId);
  if (!opts.includeDone) q = q.is("completed_at", null);
  const { data, error } = await q.order("due_at", { ascending: true }).limit(opts.limit ?? 300);
  if (error) console.error("[reminders] load", error.message);
  return (data ?? []).map((r) => ({ ...r, application: Array.isArray(r.application) ? (r.application[0] ?? null) : r.application })) as ReminderRow[];
}

/** When the reminder will next fire (snooze wins over the due date). */
export function effectiveDue(r: Pick<ReminderRow, "due_at" | "snoozed_until">): string {
  return r.snoozed_until && Date.parse(r.snoozed_until) > Date.parse(r.due_at) ? r.snoozed_until : r.due_at;
}
