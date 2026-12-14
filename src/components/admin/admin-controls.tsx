"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { resolveReport, setAdminRole, setUserPlan, updateSource } from "@/server/admin/actions";

function useRun() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
    });
  return { msg, pending, run };
}
const Msg = ({ msg }: { msg: { ok: boolean; text: string } | null }) =>
  msg ? <span className={msg.ok ? "text-xs text-success-600" : "text-xs text-danger-600"}>{msg.text}</span> : null;

export function UserControls({ userId, plan, isAdmin, paysByStripe }: { userId: string; plan: string; isAdmin: boolean; paysByStripe: boolean }) {
  const { msg, pending, run } = useRun();
  const [choice, setChoice] = useState(plan);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {paysByStripe ? (
        <span className="text-xs text-ink-faint">Pays via Stripe</span>
      ) : (
        <>
          <select aria-label="Plan" value={choice} onChange={(e) => setChoice(e.target.value)} className="h-8 rounded-md border border-line bg-surface px-2 text-sm">
            {["free", "pro", "premium"].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <Button size="sm" variant="secondary" disabled={pending || choice === plan} onClick={() => run(() => setUserPlan(userId, choice))}>
            Set plan
          </Button>
        </>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (confirm(isAdmin ? "Remove admin access?" : "Give this person full admin access?")) run(() => setAdminRole(userId, !isAdmin));
        }}
      >
        {isAdmin ? "Remove admin" : "Make admin"}
      </Button>
      <Msg msg={msg} />
    </div>
  );
}

export function ReportControls({ reportId }: { reportId: string }) {
  const { msg, pending, run } = useRun();
  const [note, setNote] = useState("");
  return (
    <div className="space-y-2">
      <input aria-label="Note (optional)" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="h-8 w-full rounded-md border border-line bg-surface px-2 text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pending}
          onClick={() => {
            if (confirm("Remove this listing for everyone?")) run(() => resolveReport(reportId, { action: "remove_listing", note }));
          }}
        >
          Remove listing
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => resolveReport(reportId, { action: "actioned", note }))}>
          Mark handled
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => resolveReport(reportId, { action: "dismiss", note }))}>
          Dismiss
        </Button>
        <Msg msg={msg} />
      </div>
    </div>
  );
}

export function SourceEditor({ id, status, config }: { id: string; status: string; config: string }) {
  const { msg, pending, run } = useRun();
  const [on, setOn] = useState(status === "active");
  const [text, setText] = useState(config);
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-4 accent-brand-600" /> Fetch from this source
      </label>
      <textarea aria-label="Source settings (JSON)" value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(14, Math.max(3, text.split("\n").length))} spellCheck={false} className="w-full rounded-md border border-line bg-surface px-2 py-1 font-mono text-xs" />
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => updateSource(id, { status: on ? "active" : "disabled", config: text }))}>
          Save
        </Button>
        <Msg msg={msg} />
      </div>
    </div>
  );
}
