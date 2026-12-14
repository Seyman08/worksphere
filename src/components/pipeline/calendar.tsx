import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { calendarItems, monthGrid, KIND_META, type PipelineKind } from "@/lib/pipeline";
import { cn } from "@/lib/utils";
import type { RecordRow } from "@/server/pipeline";

const TONES = {
  deadline: "bg-danger-50 text-danger-900",
  interview: "bg-warning-50 text-warning-900",
  followup: "bg-brand-50 text-brand-900",
  milestone: "bg-muted text-ink-soft",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Month view of interviews, deadlines, follow-ups and submission dates. */
export function PipelineCalendar({ kind, records, month }: { kind: PipelineKind; records: RecordRow[]; month: string | undefined }) {
  const today = new Date().toISOString().slice(0, 10);
  const valid = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7);
  const [y, m] = valid.split("-").map(Number) as [number, number];
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const items = calendarItems(records);
  const byDay = new Map<string, typeof items>();
  for (const item of items) {
    const day = item.date.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }
  const base = KIND_META[kind].base;
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const upcoming = items.filter((i) => i.date.slice(0, 10) >= today && i.tone !== "milestone").slice(0, 8);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="flex gap-1">
          <Link href={`${base}?view=calendar&month=${prev}`} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Previous month">
            <ChevronLeft />
          </Link>
          <Link href={`${base}?view=calendar`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Today
          </Link>
          <Link href={`${base}?view=calendar&month=${next}`} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Next month">
            <ChevronRight />
          </Link>
        </div>
      </div>

      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
        <div className="grid grid-cols-7 border-b border-line bg-muted/50 text-xs font-medium text-ink-soft">
          {WEEKDAYS.map((d) => (
            <div key={d} className="px-2 py-1.5">
              {d}
            </div>
          ))}
        </div>
        {monthGrid(y, m).map((week) => (
          <div key={week[0]} className="grid grid-cols-7 border-b border-line last:border-0">
            {week.map((day) => {
              const inMonth = day.slice(0, 7) === valid;
              const dayItems = byDay.get(day) ?? [];
              return (
                <div key={day} className={cn("min-h-24 border-r border-line p-1.5 last:border-0", !inMonth && "bg-muted/40")}>
                  <div className={cn("mb-1 text-xs", day === today ? "inline-flex size-5 items-center justify-center rounded-full bg-brand-600 font-semibold text-white" : inMonth ? "text-ink-soft" : "text-ink-faint")}>
                    {Number(day.slice(8))}
                  </div>
                  <ul className="space-y-1">
                    {dayItems.slice(0, 3).map((item) => (
                      <li key={item.id}>
                        <Link href={`${base}/${item.recordId}`} className={cn("block truncate rounded px-1.5 py-0.5 text-xs hover:underline", TONES[item.tone])} title={`${item.label}: ${item.title}`}>
                          {item.label}: {item.title}
                        </Link>
                      </li>
                    ))}
                    {dayItems.length > 3 ? <li className="px-1.5 text-xs text-ink-faint">+{dayItems.length - 3} more</li> : null}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <section aria-labelledby="upcoming-heading" className="rounded-xl border border-line bg-surface p-4">
        <h3 id="upcoming-heading" className="mb-2 text-sm font-semibold">
          Coming up
        </h3>
        {upcoming.length === 0 ? (
          <p className="text-sm text-ink-soft">Nothing scheduled. Add follow-up dates and interviews to your {KIND_META[kind].nounPlural} to see them here.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {upcoming.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`${base}/${item.recordId}`} className="min-w-0 truncate hover:underline">
                  <span className={cn("mr-2 rounded px-1.5 py-0.5 text-xs", TONES[item.tone])}>{item.label}</span>
                  {item.title}
                </Link>
                <time dateTime={item.date} className="shrink-0 text-ink-faint">
                  {new Date(item.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
