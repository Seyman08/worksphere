"use client";

import { Check, Copy, RefreshCw, Unplug } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { applyEmailStatus, cleanUpImportedEmails, deleteEmail, disconnectIntegration, dismissEmail, linkEmail, rotateForwardingAddress, syncNow } from "@/server/email/actions";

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
  msg ? <p className={msg.ok ? "text-xs text-success-600" : "text-xs text-danger-600"}>{msg.text}</p> : null;

export function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="break-all rounded-lg border border-line bg-muted px-3 py-2 text-sm">{address}</code>
      <Button
        size="sm"
        variant="secondary"
        onClick={async () => {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function RotateAddress() {
  const { msg, pending, run } = useRun();
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        loading={pending}
        onClick={() => {
          if (confirm("Create a new address? The current one will stop working straight away.")) run(rotateForwardingAddress);
        }}
      >
        <RefreshCw aria-hidden /> New address
      </Button>
      <Msg msg={msg} />
    </div>
  );
}

export function IntegrationActions({ id }: { id: string }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => syncNow(id))}>
          <RefreshCw aria-hidden /> Sync now
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (confirm("Disconnect this inbox? We'll stop reading it. Job emails already imported stay until you delete them.")) run(() => disconnectIntegration(id));
          }}
        >
          <Unplug aria-hidden /> Disconnect
        </Button>
      </div>
      <Msg msg={msg} />
    </div>
  );
}

export function EmailReview({
  id,
  suggested,
  linkedId,
  canApplyStatus,
  statusLabel,
  records,
}: {
  id: string;
  suggested: { id: string; label: string } | null;
  linkedId: string | null;
  canApplyStatus: boolean;
  statusLabel: string | null;
  records: { id: string; label: string }[];
}) {
  const { msg, pending, run } = useRun();
  const [choice, setChoice] = useState(suggested?.id ?? records[0]?.id ?? "");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {suggested && !linkedId ? (
          <Button size="sm" loading={pending} onClick={() => run(() => linkEmail(id, suggested.id))}>
            <Check aria-hidden /> Yes, it&apos;s about {suggested.label}
          </Button>
        ) : null}
        {!linkedId && records.length ? (
          <span className="flex items-center gap-2">
            <select aria-label="Application this email is about" value={choice} onChange={(e) => setChoice(e.target.value)} className="h-9 max-w-64 rounded-lg border border-line bg-surface px-2 text-sm">
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" disabled={pending || !choice} onClick={() => run(() => linkEmail(id, choice))}>
              Link
            </Button>
          </span>
        ) : null}
        {linkedId && canApplyStatus && statusLabel ? (
          <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => applyEmailStatus(id))}>
            Move to {statusLabel}
          </Button>
        ) : null}
        {!linkedId ? (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => dismissEmail(id))}>
            Not job-related
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (confirm("Delete this email from Worksphere? It stays in your own inbox.")) run(() => deleteEmail(id));
          }}
        >
          Delete
        </Button>
      </div>
      <Msg msg={msg} />
    </div>
  );
}

export function CleanUpButton() {
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-1">
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() => {
          if (confirm("Remove imported emails that aren't about anything you track? Emails you've linked yourself and forwarded emails are kept.")) run(cleanUpImportedEmails);
        }}
      >
        Clean up imported emails
      </Button>
      <Msg msg={msg} />
    </div>
  );
}
