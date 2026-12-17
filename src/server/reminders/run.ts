import "server-only";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { pushPending } from "@/server/push/send";
import { buildDigest, emailConfigured, sendEmail, type DigestItem } from "./email";

/** Delivers due reminders for every user, then emails those who want email. */
export async function runReminders(now = new Date()) {
  const admin = createAdminClient();
  const { data: delivered, error } = await admin.rpc("deliver_due_reminders", { p_user: null });
  if (error) throw new Error(`deliver_due_reminders: ${error.message}`);
  const push = await pushPending(admin).catch(() => null);

  if (!emailConfigured()) return { delivered: delivered ?? 0, push, emailed: 0, emailSkipped: "RESEND_API_KEY or EMAIL_FROM not set" };

  const { data: rows, error: loadError } = await admin
    .from("reminders")
    .select("id, user_id, title, notes, due_at, application_id, application:applications(kind)")
    .is("emailed_at", null)
    .is("completed_at", null)
    .not("notified_at", "is", null)
    .limit(2000);
  if (loadError) throw new Error(`load reminders: ${loadError.message}`);

  const byUser = new Map<string, typeof rows>();
  for (const r of rows ?? []) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  if (!byUser.size) return { delivered: delivered ?? 0, push, emailed: 0 };

  const ids = [...byUser.keys()];
  const [{ data: users }, { data: prefs }] = await Promise.all([
    admin.from("users").select("id, email, full_name").in("id", ids),
    admin.from("notification_preferences").select("user_id, email_enabled, email_digest").in("user_id", ids),
  ]);
  const monday = now.getUTCDay() === 1;
  let emailed = 0;
  for (const [userId, items] of byUser) {
    const user = users?.find((u) => u.id === userId);
    const pref = prefs?.find((p) => p.user_id === userId);
    const wants = (pref?.email_enabled ?? true) && pref?.email_digest !== "off" && (pref?.email_digest !== "weekly" || monday);
    const reminderIds = items!.map((i) => i.id);
    if (!user?.email || !wants) {
      // Not wanted (or weekly and not Monday): leave weekly ones for Monday, mark the rest handled.
      if (pref?.email_digest !== "weekly") await admin.from("reminders").update({ emailed_at: now.toISOString() }).in("id", reminderIds);
      continue;
    }
    const digest: DigestItem[] = items!.map((i) => {
      const app = Array.isArray(i.application) ? i.application[0] : i.application;
      return {
        title: i.title,
        notes: i.notes,
        due_at: i.due_at,
        link_path: i.application_id ? `/${app?.kind === "freelance" ? "freelance" : "applications"}/${i.application_id}` : "/reminders",
      };
    });
    if (await sendEmail(user.email, buildDigest(user.full_name, digest, publicEnv.siteUrl))) {
      await admin.from("reminders").update({ emailed_at: now.toISOString() }).in("id", reminderIds);
      emailed++;
    }
  }
  return { delivered: delivered ?? 0, push, emailed };
}
