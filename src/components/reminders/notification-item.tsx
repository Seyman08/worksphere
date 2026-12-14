"use client";

import { useRouter } from "next/navigation";
import { CheckCheck, X } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { deleteNotification, markAllNotificationsRead, markNotificationRead } from "@/server/reminders/actions";

type N = { id: string; title: string; body: string | null; link_path: string | null; read_at: string | null; created_at: string };

export function NotificationItem({ n }: { n: N }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const unread = !n.read_at;
  return (
    <li className={cn("flex items-start gap-3 p-4", unread && "bg-brand-50/40", pending && "opacity-60")}>
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", unread ? "bg-brand-600" : "bg-transparent")} aria-hidden />
      <button
        type="button"
        className="min-w-0 flex-1 text-left text-sm"
        onClick={() =>
          start(async () => {
            if (unread) await markNotificationRead(n.id);
            if (n.link_path) router.push(n.link_path);
            else router.refresh();
          })
        }
      >
        <span className={cn("block", unread && "font-semibold")}>{n.title}</span>
        {n.body ? <span className="block text-ink-soft">{n.body}</span> : null}
        <span className="block text-xs text-ink-faint">
          {new Date(n.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
          {unread ? <span className="sr-only"> (unread)</span> : null}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Remove notification: ${n.title}`}
        className="rounded p-1.5 text-ink-faint hover:bg-muted"
        onClick={() => start(async () => void (await deleteNotification(n.id)))}
      >
        <X className="size-4" />
      </button>
    </li>
  );
}

export function MarkAllRead() {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" loading={pending} onClick={() => start(async () => void (await markAllNotificationsRead()))}>
      <CheckCheck aria-hidden /> Mark all as read
    </Button>
  );
}
