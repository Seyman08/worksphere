"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { pushConfigured, sendPushToUser } from "./send";

const subSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
  userAgent: z.string().max(300).optional(),
});

async function user() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

/** Saves this device's push subscription and turns push on for the account. */
export async function savePushSubscription(input: unknown): Promise<ActionResult> {
  if (!pushConfigured()) return fail("Push notifications aren't switched on for this site yet.");
  const parsed = subSchema.safeParse(input);
  if (!parsed.success) return fail("Your browser sent an invalid subscription. Please try again.");
  const { supabase, userId } = await user();
  if (!userId) return fail("Your session has expired. Please sign in again.");
  // A device belongs to whoever enabled it last (e.g. a shared laptop).
  const admin = createAdminClient();
  await admin.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  const { error } = await admin.from("push_subscriptions").insert({
    user_id: userId,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    user_agent: parsed.data.userAgent ?? null,
  });
  if (error) return fail("We couldn't turn on notifications. Please try again.");
  await supabase.from("notification_preferences").update({ browser_enabled: true }).eq("user_id", userId);
  return { ok: true, message: "Notifications are on for this device." };
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  const { supabase, userId } = await user();
  if (!userId) return fail("Your session has expired. Please sign in again.");
  await supabase.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint.slice(0, 1000));
  const { count } = await supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (!count) await supabase.from("notification_preferences").update({ browser_enabled: false }).eq("user_id", userId);
  return { ok: true, message: "Notifications are off for this device." };
}

export async function sendTestPush(): Promise<ActionResult> {
  const { userId } = await user();
  if (!userId) return fail("Your session has expired. Please sign in again.");
  const sent = await sendPushToUser(createAdminClient(), userId, { title: "Worksphere notifications work", body: "You'll get reminders, job alerts and job emails here.", url: "/notifications", tag: "test" });
  return sent ? { ok: true, message: `Sent to ${sent} device${sent === 1 ? "" : "s"}.` } : fail("No devices have notifications turned on yet.");
}
