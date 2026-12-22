"use client";

import Link from "next/link";
import { ChevronDown, Flag } from "lucide-react";
import { useState, useTransition } from "react";
import { SaveButton } from "@/components/discover/save-button";
import { TrackButton } from "@/components/pipeline/track-button";
import { kindForCategory } from "@/lib/pipeline";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import { updateSaved } from "@/server/pipeline-actions";

export type SavedRow = {
  id: string;
  created_at: string;
  priority: number;
  notes: string | null;
  follow_up_at: string | null;
  collection_id: string | null;
  tracked: { id: string; base: string } | null;
  opportunity: { id: string; title: string; category: string; status: string; is_user_submitted: boolean; summary: string };
};

const PRIORITY = { 1: { label: "High", className: "text-danger-600" }, 2: { label: "Medium", className: "text-ink-soft" }, 3: { label: "Low", className: "text-ink-faint" } } as const;
const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";

export function SavedItem({ row, collections }: { row: SavedRow; collections: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    priority: String(row.priority),
    collection_id: row.collection_id ?? "",
    notes: row.notes ?? "",
    follow_up_at: row.follow_up_at?.slice(0, 10) ?? "",
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const o = row.opportunity;
  const p = PRIORITY[row.priority as 1 | 2 | 3] ?? PRIORITY[2];
  const overdue = row.follow_up_at && row.follow_up_at < new Date().toISOString();

  return (
    <li className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/discover/${o.id}`} className="font-medium hover:text-brand-700 hover:underline">
            {o.title}
          </Link>
          <p className="text-sm text-ink-soft">{o.summary}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-faint">
            <span className={cn("inline-flex items-center gap-1", p.className)}>
              <Flag className="size-3" aria-hidden /> {p.label} priority
            </span>
            {row.follow_up_at ? <span className={overdue ? "text-danger-600" : ""}>Follow up {new Date(row.follow_up_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span> : null}
            {o.is_user_submitted ? <span>Added by you</span> : null}
            {o.status !== "active" ? <span className="text-warning-900">No longer available</span> : null}
          </p>
          {row.notes && !open ? <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{row.notes}</p> : null}
        </div>
        <SaveButton opportunityId={o.id} initialSaved />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {row.tracked ? (
          <Link href={`${row.tracked.base}/${row.tracked.id}`} className="text-sm font-medium text-brand-700 hover:underline">
            Open {row.tracked.base === "/freelance" ? "project" : "application"} →
          </Link>
        ) : (
          <TrackButton kind={kindForCategory(o.category)} opportunityId={o.id} savedId={row.id} size="sm" />
        )}
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          Notes, priority and follow-up <ChevronDown className={cn("transition-transform", open && "rotate-180")} aria-hidden />
        </Button>
      </div>

      {open ? (
        <form
          className="mt-3 grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await updateSaved(row.id, form);
              setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
            });
          }}
        >
          <Field id={`p-${row.id}`} label="Priority">
            <select id={`p-${row.id}`} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={selectClass}>
              <option value="1">High</option>
              <option value="2">Medium</option>
              <option value="3">Low</option>
            </select>
          </Field>
          <Field id={`c-${row.id}`} label="Collection">
            <select id={`c-${row.id}`} value={form.collection_id} onChange={(e) => setForm({ ...form, collection_id: e.target.value })} className={selectClass}>
              <option value="">None</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`f-${row.id}`} label="Follow up on">
            <Input id={`f-${row.id}`} type="date" value={form.follow_up_at} onChange={(e) => setForm({ ...form, follow_up_at: e.target.value })} />
          </Field>
          <div className="sm:col-span-3">
            <Field id={`n-${row.id}`} label="Notes">
              <textarea
                id={`n-${row.id}`}
                rows={3}
                maxLength={5000}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
              />
            </Field>
          </div>
          <div className="flex items-center gap-3 sm:col-span-3">
            <Button type="submit" size="sm" loading={pending}>
              Save
            </Button>
            {msg ? <span className={msg.ok ? "text-sm text-success-600" : "text-sm text-danger-600"}>{msg.text}</span> : null}
          </div>
        </form>
      ) : null}
    </li>
  );
}
