"use client";

import Link from "next/link";
import { CalendarClock, GripVertical } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { formatPay, relativeDate } from "@/lib/format";
import { KIND_META, STATUSES, TONE_CLASSES, type PipelineKind } from "@/lib/pipeline";
import { cn } from "@/lib/utils";
import { setStatus } from "@/server/pipeline-actions";
import type { RecordRow } from "@/server/pipeline";

type Card = Pick<
  RecordRow,
  "id" | "title" | "organisation_name" | "status" | "custom_stage" | "follow_up_at" | "salary_expectation" | "salary_currency" | "proposed_budget" | "original_budget" | "budget_currency" | "interview_details" | "updated_at"
>;

function nextInterview(card: Card): string | null {
  const now = new Date().toISOString();
  return card.interview_details.map((i) => i.at).filter((at) => at >= now).sort()[0] ?? null;
}

/**
 * Kanban board. Drag a card to another column, or use the status menu on
 * the card (keyboard, screen readers and touch screens).
 */
export function Board({ kind, records }: { kind: PipelineKind; records: Card[] }) {
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [cards, moveOptimistic] = useOptimistic(records, (state, move: { id: string; status: string }) =>
    state.map((c) => (c.id === move.id ? { ...c, status: move.status } : c)),
  );

  function move(id: string, status: string) {
    const card = cards.find((c) => c.id === id);
    if (!card || card.status === status) return;
    setError(null);
    startTransition(async () => {
      moveOptimistic({ id, status });
      const r = await setStatus(id, status);
      if (!r.ok) setError(r.error);
    });
  }

  const base = KIND_META[kind].base;
  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-sm text-danger-600">
          {error}
        </p>
      ) : null}
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        <div className="flex min-w-max gap-3">
          {STATUSES[kind].map((col) => {
            const items = cards.filter((c) => c.status === col.value);
            return (
              <section
                key={col.value}
                aria-label={`${col.label}, ${items.length} item${items.length === 1 ? "" : "s"}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(col.value);
                }}
                onDragLeave={() => setOver((o) => (o === col.value ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData("text/plain");
                  if (id) move(id, col.value);
                }}
                className={cn(
                  "flex w-64 shrink-0 flex-col rounded-xl border bg-muted/60 p-2 transition-colors",
                  over === col.value ? "border-brand-500 bg-brand-50" : "border-transparent",
                  col.closed ? "opacity-90" : "",
                )}
              >
                <header className="mb-2 flex items-center justify-between px-1">
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", TONE_CLASSES[col.tone])}>{col.label}</span>
                  <span className="text-xs tabular-nums text-ink-faint">{items.length}</span>
                </header>
                <ul className="flex min-h-16 flex-col gap-2">
                  {items.map((card) => {
                    const pay =
                      kind === "employment"
                        ? formatPay(card.salary_expectation, null, card.salary_currency)
                        : formatPay(card.proposed_budget ?? card.original_budget, null, card.budget_currency);
                    const interview = nextInterview(card);
                    return (
                      <li
                        key={card.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", card.id);
                          e.dataTransfer.effectAllowed = "move";
                          setDragging(card.id);
                        }}
                        onDragEnd={() => setDragging(null)}
                        className={cn(
                          "group rounded-lg border border-line bg-surface p-3 shadow-xs",
                          dragging === card.id ? "opacity-50" : "",
                        )}
                      >
                        <div className="flex items-start gap-1.5">
                          <GripVertical className="mt-0.5 size-4 shrink-0 cursor-grab text-ink-faint" aria-hidden />
                          <div className="min-w-0 flex-1">
                            <Link href={`${base}/${card.id}`} className="block text-sm font-medium leading-snug hover:text-brand-700 hover:underline">
                              {card.title}
                            </Link>
                            {card.organisation_name ? <p className="truncate text-xs text-ink-soft">{card.organisation_name}</p> : null}
                            {card.custom_stage ? <p className="mt-1 text-xs text-brand-700">{card.custom_stage}</p> : null}
                            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-faint">
                              {pay ? <span>{pay}</span> : null}
                              {interview ? (
                                <span className="inline-flex items-center gap-1 text-warning-900">
                                  <CalendarClock className="size-3" aria-hidden /> Interview {relativeDate(interview)?.toLowerCase()}
                                </span>
                              ) : card.follow_up_at ? (
                                <span className={cn(card.follow_up_at < new Date().toISOString() ? "text-danger-600" : "")}>
                                  Follow up {relativeDate(card.follow_up_at)?.toLowerCase()}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <label className="sr-only" htmlFor={`status-${card.id}`}>
                          Status for {card.title}
                        </label>
                        <select
                          id={`status-${card.id}`}
                          value={card.status}
                          onChange={(e) => move(card.id, e.target.value)}
                          className="mt-2 w-full rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink-soft opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                        >
                          {STATUSES[kind].map((s) => (
                            <option key={s.value} value={s.value}>
                              Move to: {s.label}
                            </option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
