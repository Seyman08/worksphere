"use client";

import Link from "next/link";
import { AlarmClock, Check, RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { completeReminder, deleteReminder, snoozeReminder } from "@/server/reminders/actions";

export type ReminderView = {
  id: string;
  title: string;
  notes: string | null;
  kindLabel: string;
  origin: "manual" | "auto";
  due: string; // effective due time (ISO)
  done: boolean;
  overdue: boolean;
  link: { href: string; label: string } | null;
};

const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function snoozeTimes() {
  const now = new Date();
  const inHour = new Date(now.getTime() + 3_600_000);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const week = new Date(now);
  week.setDate(now.getDate() + 7);
  week.setHours(9, 0, 0, 0);
  return [
    { label: "In 1 hour", at: inHour },
    { label: "Tomorrow 9:00", at: tomorrow },
    { label: "Next week", at: week },
  ];
}

export function ReminderItem({ r }: { r: ReminderView }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const res = await fn();
      setError(res.ok ? null : res.error);
    });

  return (
    <li className={cn("flex items-start gap-3 py-3", pending && "opacity-60")}>
      <button
        type="button"
        aria-label={r.done ? `Reopen ${r.title}` : `Mark ${r.title} as done`}
        disabled={pending}
        onClick={() => run(() => completeReminder(r.id, !r.done))}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2",
          r.done ? "border-success-600 bg-success-600 text-white" : "border-line hover:border-brand-600",
        )}
      >
        {r.done ? <Check className="size-3" aria-hidden /> : null}
      </button>
      <div className="min-w-0 flex-1 text-sm">
        <p className={cn("font-medium", r.done && "text-ink-faint line-through")}>{r.title}</p>
        <p className="text-xs text-ink-faint">
          <span className={r.overdue && !r.done ? "font-medium text-danger-600" : undefined}>{fmt(r.due)}</span> · {r.kindLabel}
          {r.origin === "auto" ? " · from a date you entered" : ""}
          {r.link ? (
            <>
              {" · "}
              <Link href={r.link.href} className="text-brand-700 hover:underline">
                {r.link.label}
              </Link>
            </>
          ) : null}
        </p>
        {r.notes ? <p className="mt-0.5 whitespace-pre-line text-ink-soft">{r.notes}</p> : null}
        {error ? <p className="text-xs text-danger-600">{error}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {r.done ? (
          <button type="button" aria-label="Reopen" className="rounded p-1.5 text-ink-faint hover:bg-muted" onClick={() => run(() => completeReminder(r.id, false))}>
            <RotateCcw className="size-4" />
          </button>
        ) : (
          <details className="relative">
            <summary aria-label={`Snooze ${r.title}`} className="flex cursor-pointer list-none rounded p-1.5 text-ink-faint hover:bg-muted [&::-webkit-details-marker]:hidden">
              <AlarmClock className="size-4" />
            </summary>
            <div className="absolute right-0 z-20 mt-1 w-40 rounded-lg border border-line bg-surface p-1 shadow-lg">
              {snoozeTimes().map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={(e) => {
                    (e.currentTarget.closest("details") as HTMLDetailsElement).open = false;
                    run(() => snoozeReminder(r.id, { until: s.at.toISOString() }));
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </details>
        )}
        {r.origin === "manual" ? (
          <button
            type="button"
            aria-label={`Delete ${r.title}`}
            className="rounded p-1.5 text-ink-faint hover:bg-muted hover:text-danger-600"
            onClick={() => {
              if (confirm("Delete this reminder?")) run(() => deleteReminder(r.id));
            }}
          >
            <Trash2 className="size-4" />
          </button>
        ) : null}
      </div>
    </li>
  );
}
