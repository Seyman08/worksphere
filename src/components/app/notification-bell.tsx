import Link from "next/link";
import { Bell } from "lucide-react";

/** The bell with its unread count (worked out once per page by the layout). */
export function NotificationBell({ unread }: { unread: number }) {
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Link
      href="/notifications"
      aria-label={label}
      className="relative flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-[0_8px_18px_-12px_rgb(47_95_214/0.6)] transition-transform hover:text-brand-700 active:scale-95"
    >
      <Bell className={unread ? "size-5 origin-top animate-wiggle" : "size-5"} aria-hidden />
      {unread ? (
        <span className="absolute -right-1 -top-1 flex min-w-5 animate-pop-in items-center justify-center rounded-full border-2 border-canvas bg-danger-600 px-1 text-[11px] font-black leading-4 text-white" aria-hidden>
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
