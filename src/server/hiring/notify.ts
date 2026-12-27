import "server-only";
import { notifyTelegram } from "@/server/telegram/send";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { pushPending } from "@/server/push/send";
import { emailConfigured, sendEmail } from "@/server/reminders/email";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Tells someone about hiring activity: the bell, a phone push (if they turned
 * it on) and an email (if email is set up on the site and they haven't turned
 * emails off). Never throws: a failed notice mustn't undo the action.
 */
export async function notifyUser(admin: SupabaseClient, userId: string, n: { title: string; body?: string; link: string }) {
  try {
    await admin.from("notifications").insert({ user_id: userId, type: "hiring", title: n.title.slice(0, 200), body: n.body?.slice(0, 500) ?? null, link_path: n.link });
    await pushPending(admin, userId).catch(() => null);
    // Their phone is always with them: Telegram too, if they've linked it.
    await notifyTelegram(admin, userId, { title: n.title, lines: n.body ? [n.body] : [], link: n.link }).catch(() => null);
    if (!emailConfigured()) return;
    const [{ data: user }, { data: prefs }] = await Promise.all([
      admin.from("users").select("email, full_name").eq("id", userId).maybeSingle(),
      admin.from("notification_preferences").select("email_enabled").eq("user_id", userId).maybeSingle(),
    ]);
    if (!user?.email || prefs?.email_enabled === false) return;
    const url = `${publicEnv.siteUrl.replace(/\/$/, "")}${n.link}`;
    const hi = `Hi${user.full_name ? ` ${user.full_name}` : ""},`;
    await sendEmail(user.email as string, {
      subject: n.title,
      text: [hi, "", n.title, ...(n.body ? ["", n.body] : []), "", url].join("\n"),
      html: `<p>${esc(hi)}</p><p><strong>${esc(n.title)}</strong></p>${n.body ? `<p>${esc(n.body)}</p>` : ""}<p><a href="${esc(url)}">Open in Worksphere</a></p>`,
    });
  } catch (error) {
    console.error("[hiring] notify", error);
  }
}

/** Every admin, for "a post is waiting for review". */
export async function notifyAdmins(admin: SupabaseClient, n: { title: string; body?: string; link: string }) {
  const { data } = await admin.from("user_roles").select("user_id").eq("role", "admin");
  for (const r of data ?? []) await notifyUser(admin, r.user_id as string, n);
}
