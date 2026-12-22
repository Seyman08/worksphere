import Link from "next/link";
import { Bell } from "lucide-react";
import { deliverAndCountUnread } from "@/server/reminders/queries";

/** Delivers any due reminders for this user, then shows the unread count. */
export async function NotificationBell() {
  const unread = await deliverAndCountUnread().catch(() => 0);
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Link href="/notifications" aria-label={label} className="relative rounded-lg p-2 text-ink-soft hover:bg-muted hover:text-ink">
      <Bell className={unread ? "size-5 origin-top animate-wiggle" : "size-5"} aria-hidden />
      {unread ? (
        <span className="absolute -right-0.5 -top-0.5 flex animate-pop-in min-w-5 items-center justify-center rounded-full bg-danger-600 px-1 text-[11px] font-semibold leading-5 text-white" aria-hidden>
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
