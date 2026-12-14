"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatPay, relativeDate } from "@/lib/format";
import { KIND_META, STATUSES, type PipelineKind } from "@/lib/pipeline";
import { bulkAction } from "@/server/pipeline-actions";
import type { RecordRow } from "@/server/pipeline";
import { StatusBadge } from "./status-badge";

type Row = Pick<
  RecordRow,
  "id" | "title" | "organisation_name" | "status" | "custom_stage" | "follow_up_at" | "applied_at" | "proposal_submitted_at" | "updated_at" | "salary_expectation" | "salary_currency" | "proposed_budget" | "original_budget" | "budget_currency"
>;
type SortKey = "title" | "organisation_name" | "status" | "date" | "follow_up_at" | "updated_at";

const inputClass = "h-9 rounded-lg border border-line bg-surface px-3 text-sm";

export function RecordsTable({ kind, records }: { kind: PipelineKind; records: Row[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatusFilter] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "updated_at", dir: -1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const order = STATUSES[kind].map((s) => s.value);
  const dateKey = kind === "employment" ? "applied_at" : "proposal_submitted_at";

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = records.filter(
      (r) => (!status || r.status === status) && (!q || `${r.title} ${r.organisation_name ?? ""} ${r.custom_stage ?? ""}`.toLowerCase().includes(q)),
    );
    const value = (r: Row): string | number => {
      if (sort.key === "status") return order.indexOf(r.status);
      if (sort.key === "date") return r[dateKey] ?? "";
      return (r[sort.key] ?? "").toString().toLowerCase();
    };
    return [...filtered].sort((a, b) => (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0) * sort.dir);
  }, [records, query, status, sort, order, dateKey]);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function runBulk(action: "status" | "delete") {
    setMessage(null);
    startTransition(async () => {
      const r = await bulkAction(kind, { ids: [...selected], action, status: bulkStatus || undefined });
      setMessage(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      if (r.ok) {
        setSelected(new Set());
        setConfirmDelete(false);
      }
    });
  }

  // A render helper (not a component) so React doesn't remount headers on each render.
  function header(k: SortKey, label: string) {
    const active = sort.key === k;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className="px-3 py-2 text-left font-medium">
        <button type="button" className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort({ key: k, dir: active ? (sort.dir === 1 ? -1 : 1) : 1 })}>
          {label}
          {active ? sort.dir === 1 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden /> : null}
        </button>
      </th>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or organisation" aria-label="Search records" className={`${inputClass} min-w-56 flex-1`} />
        <select value={status} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className={inputClass}>
          <option value="">All statuses</option>
          {STATUSES[kind].map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm" role="region" aria-label="Bulk actions">
          <span className="font-medium">{selected.size} selected</span>
          <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} aria-label="New status" className="h-8 rounded-md border border-line bg-surface px-2 text-sm">
            <option value="">Change status to…</option>
            {STATUSES[kind].map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <Button size="sm" variant="secondary" disabled={!bulkStatus} loading={pending && !confirmDelete} onClick={() => runBulk("status")}>
            Apply
          </Button>
          {confirmDelete ? (
            <>
              <span>Delete {selected.size}?</span>
              <Button size="sm" variant="danger" loading={pending} onClick={() => runBulk("delete")}>
                Delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
        </div>
      ) : null}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-success-600" : "text-sm text-danger-600"}>
          {message.text}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-line text-ink-soft">
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" className="size-4 accent-brand-600" />
              </th>
              {header("title", "Title")}
              {header("organisation_name", kind === "employment" ? "Employer" : "Client")}
              {header("status", "Status")}
              {header("date", kind === "employment" ? "Applied" : "Proposal sent")}
              {header("follow_up_at", "Follow up")}
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {kind === "employment" ? "Salary" : "Budget"}
              </th>
              {header("updated_at", "Updated")}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-ink-soft">
                  {records.length ? "Nothing matches that search." : `No ${KIND_META[kind].nounPlural} yet.`}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className={selected.has(r.id) ? "bg-brand-50/50" : ""}>
                  <td className="px-3 py-2">
                    <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.title}`} className="size-4 accent-brand-600" />
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`${KIND_META[kind].base}/${r.id}`} className="font-medium hover:text-brand-700 hover:underline">
                      {r.title}
                    </Link>
                    {r.custom_stage ? <span className="block text-xs text-brand-700">{r.custom_stage}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-ink-soft">{r.organisation_name ?? "—"}</td>
                  <td className="px-3 py-2">
                    <StatusBadge kind={kind} status={r.status} />
                  </td>
                  <td className="px-3 py-2 text-ink-soft">{relativeDate(r[dateKey]) ?? "—"}</td>
                  <td className={`px-3 py-2 ${r.follow_up_at && r.follow_up_at < new Date().toISOString() ? "text-danger-600" : "text-ink-soft"}`}>
                    {relativeDate(r.follow_up_at) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-ink-soft">
                    {(kind === "employment"
                      ? formatPay(r.salary_expectation, null, r.salary_currency)
                      : formatPay(r.proposed_budget ?? r.original_budget, null, r.budget_currency)) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-ink-faint">{relativeDate(r.updated_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
