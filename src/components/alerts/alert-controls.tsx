"use client";

import { BellPlus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form-controls";
import type { ActionResult } from "@/lib/action-result";
import { ALERT_FREQUENCIES, type AlertFrequency } from "@/lib/validation/alerts";
import { createSavedSearch, deleteSavedSearch, updateSavedSearch } from "@/server/alerts/actions";

function useRun() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
    });
  return { msg, pending, run };
}
const selectClass = "h-9 rounded-lg border border-line bg-surface px-2 text-sm";

/** "Get alerts for this search" on the Discover page. */
export function SaveSearchButton({ query, suggestedName, hasKeywords = true }: { query: string; suggestedName: string; hasKeywords?: boolean }) {
  const [open, setOpen] = useState(false);
  // With no search words, the box asks for the job instead, and that's what the alert looks for.
  const [name, setName] = useState(hasKeywords ? suggestedName : "");
  const saveQuery = () => (hasKeywords ? query : [query.replace(/^\?/, ""), `q=${encodeURIComponent(name.trim())}`].filter(Boolean).join("&"));
  const [frequency, setFrequency] = useState<AlertFrequency>("daily");
  const [email, setEmail] = useState(true);
  const { msg, pending, run } = useRun();

  if (!open)
    return (
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <BellPlus aria-hidden /> Get alerts
      </Button>
    );
  return (
    <div className="w-full space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4 text-sm sm:w-96">
      <p className="font-medium">{hasKeywords ? "Tell me about new jobs for this search" : "Tell me about new jobs for a role"}</p>
      <label className="block">
        <span className="text-xs text-ink-soft">{hasKeywords ? "Alert name" : "Job title (for example WordPress Developer)"}</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="mt-1" placeholder={hasKeywords ? undefined : "WordPress Developer"} />
      </label>
      <p className="text-xs text-ink-soft">Only jobs with this in their title count. On days with none, we&apos;ll tell you that too.</p>
      <label className="block">
        <span className="text-xs text-ink-soft">How often</span>
        <select value={frequency} onChange={(e) => setFrequency(e.target.value as AlertFrequency)} className={`${selectClass} mt-1 w-full`}>
          {(Object.keys(ALERT_FREQUENCIES) as AlertFrequency[])
            .filter((f) => f !== "off")
            .map((f) => (
              <option key={f} value={f}>
                {ALERT_FREQUENCIES[f]}
              </option>
            ))}
        </select>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="size-4 accent-brand-600" /> Email me as well as the bell
      </label>
      {msg ? (
        <p className={msg.ok ? "text-success-600" : "text-danger-600"}>
          {msg.text}{" "}
          {msg.ok ? (
            <Link href="/alerts" className="underline">
              Manage alerts
            </Link>
          ) : null}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button size="sm" loading={pending} disabled={msg?.ok} onClick={() => run(() => createSavedSearch({ name, query: saveQuery(), frequency, email_enabled: email }))}>
          Save alert
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {msg?.ok ? "Close" : "Cancel"}
        </Button>
      </div>
    </div>
  );
}

export function AlertRow({ id, frequency, email }: { id: string; frequency: AlertFrequency; email: boolean }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="How often" defaultValue={frequency} disabled={pending} onChange={(e) => run(() => updateSavedSearch(id, { frequency: e.target.value }))} className={selectClass}>
        {(Object.keys(ALERT_FREQUENCIES) as AlertFrequency[]).map((f) => (
          <option key={f} value={f}>
            {ALERT_FREQUENCIES[f]}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" defaultChecked={email} disabled={pending} onChange={(e) => run(() => updateSavedSearch(id, { email_enabled: e.target.checked }))} className="size-4 accent-brand-600" /> Email
      </label>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Delete alert"
        disabled={pending}
        onClick={() => {
          if (confirm("Delete this alert?")) run(() => deleteSavedSearch(id));
        }}
      >
        <Trash2 aria-hidden />
      </Button>
      {msg ? <span className={msg.ok ? "text-xs text-success-600" : "text-xs text-danger-600"}>{msg.text}</span> : null}
    </div>
  );
}
