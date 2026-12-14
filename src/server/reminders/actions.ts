"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { reminderSchema, snoozeSchema } from "@/lib/validation/reminders";

const idSchema = z.uuid();
const EXPIRED = "Your session has expired. Please sign in again.";

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

function refresh() {
  revalidatePath("/reminders");
  revalidatePath("/overview");
  revalidatePath("/notifications");
}

export async function createReminder(input: unknown): Promise<ActionResult> {
  const parsed = reminderSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("reminders").insert({ ...parsed.data, user_id: userId, origin: "manual" });
  if (error) {
    console.error("[reminders] create", error);
    return fail("We couldn't save that reminder. Please try again.");
  }
  refresh();
  if (parsed.data.application_id) for (const b of ["/applications", "/freelance"]) revalidatePath(`${b}/${parsed.data.application_id}`);
  return { ok: true, message: "Reminder added." };
}

export async function updateReminder(id: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That reminder no longer exists.");
  const parsed = reminderSchema.omit({ application_id: true }).safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase
    .from("reminders")
    .update({ ...parsed.data, notified_at: null, emailed_at: null, snoozed_until: null })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return fail("We couldn't save that reminder. Please try again.");
  refresh();
  return { ok: true, message: "Saved." };
}

export async function completeReminder(id: string, done = true): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That reminder no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("reminders").update({ completed_at: done ? new Date().toISOString() : null }).eq("id", id).eq("user_id", userId);
  if (error) return fail("We couldn't update that reminder. Please try again.");
  refresh();
  return { ok: true, message: done ? "Done." : "Reopened." };
}

/** Moves the reminder to a later time; it will notify again then. */
export async function snoozeReminder(id: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That reminder no longer exists.");
  const parsed = snoozeSchema.safeParse(input);
  if (!parsed.success) return fail("Choose when to be reminded again.");
  if (Date.parse(parsed.data.until) <= Date.now()) return fail("Choose a time in the future.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase
    .from("reminders")
    .update({ snoozed_until: parsed.data.until, notified_at: null, emailed_at: null })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return fail("We couldn't snooze that reminder. Please try again.");
  refresh();
  return { ok: true, message: "Snoozed." };
}

export async function deleteReminder(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That reminder no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data } = await supabase.from("reminders").select("origin").eq("id", id).eq("user_id", userId).maybeSingle();
  if (data?.origin === "auto") return fail("This reminder comes from a date on your application. Mark it done, or change the date on the application.");
  const { error } = await supabase.from("reminders").delete().eq("id", id).eq("user_id", userId);
  if (error) return fail("We couldn't delete that reminder. Please try again.");
  refresh();
  return { ok: true, message: "Deleted." };
}

export async function markNotificationRead(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That notification no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId).is("read_at", null);
  revalidatePath("/notifications");
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.rpc("mark_all_notifications_read");
  if (error) return fail("We couldn't update your notifications. Please try again.");
  revalidatePath("/notifications");
  return { ok: true, message: "All marked as read." };
}

export async function deleteNotification(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That notification no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  await supabase.from("notifications").delete().eq("id", id).eq("user_id", userId);
  revalidatePath("/notifications");
  return { ok: true };
}
