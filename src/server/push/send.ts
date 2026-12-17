import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";

export type PushPayload = { title: string; body?: string; url?: string; tag?: string };

export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim() && process.env.VAPID_SUBJECT?.trim());
}

let configured = false;
function setup() {
  if (configured) return;
  setVapidDetails(process.env.VAPID_SUBJECT!.trim(), process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(), process.env.VAPID_PRIVATE_KEY!.trim());
  configured = true;
}

/** Sends to every device the user enabled. Dead subscriptions (unsubscribed/expired) are removed. */
export async function sendPushToUser(admin: SupabaseClient, userId: string, payload: PushPayload): Promise<number> {
  if (!pushConfigured()) return 0;
  setup();
  const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await sendNotification(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        JSON.stringify({ ...payload, body: payload.body?.slice(0, 240) }),
        { TTL: 60 * 60 * 24, urgency: "normal" },
      );
      sent++;
      await admin.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("[push] send", status, (error as Error).message);
    }
  }
  return sent;
}

/**
 * Pushes notifications that haven't been pushed yet (from the last 12 hours)
 * to people who turned push on. Several at once become one summary push.
 */
export async function pushPending(admin: SupabaseClient, userId?: string): Promise<{ users: number; pushed: number }> {
  if (!pushConfigured()) return { users: 0, pushed: 0 };
  let q = admin
    .from("notifications")
    .select("id, user_id, title, body, link_path, created_at")
    .is("pushed_at", null)
    .gte("created_at", new Date(Date.now() - 12 * 3_600_000).toISOString())
    .order("created_at", { ascending: true })
    .limit(2000);
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q;
  const byUser = new Map<string, NonNullable<typeof data>>();
  for (const n of data ?? []) byUser.set(n.user_id as string, [...(byUser.get(n.user_id as string) ?? []), n]);
  if (!byUser.size) return { users: 0, pushed: 0 };

  const { data: prefs } = await admin.from("notification_preferences").select("user_id, browser_enabled").in("user_id", [...byUser.keys()]);
  let pushed = 0;
  for (const [uid, items] of byUser) {
    if (prefs?.find((p) => p.user_id === uid)?.browser_enabled) {
      const payload: PushPayload =
        items.length === 1
          ? { title: items[0]!.title as string, body: (items[0]!.body as string | null) ?? undefined, url: (items[0]!.link_path as string | null) ?? "/notifications", tag: items[0]!.id as string }
          : { title: `${items.length} new updates`, body: items.slice(0, 3).map((i) => i.title as string).join("\n"), url: "/notifications", tag: "summary" };
      pushed += await sendPushToUser(admin, uid, payload);
    }
    await admin.from("notifications").update({ pushed_at: new Date().toISOString() }).in("id", items.map((i) => i.id as string));
  }
  return { users: byUser.size, pushed };
}
