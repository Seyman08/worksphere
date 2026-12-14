import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { MarkAllRead, NotificationItem } from "@/components/reminders/notification-item";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deliverAndCountUnread } from "@/server/reminders/queries";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireOnboardedUser();
  const unread = await deliverAndCountUnread();
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, link_path, read_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const items = data ?? [];

  return (
    <>
      <PageHeader title="Notifications" description={unread ? `${unread} unread` : "You're all caught up."} actions={unread ? <MarkAllRead /> : undefined} />
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <Bell className="mx-auto size-8 text-brand-600" aria-hidden />
          <p className="mt-3 font-medium">No notifications yet</p>
          <p className="mt-1 text-sm text-ink-soft">Reminders appear here when they&apos;re due.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {items.map((n) => (
            <NotificationItem key={n.id} n={n} />
          ))}
        </ul>
      )}
    </>
  );
}
