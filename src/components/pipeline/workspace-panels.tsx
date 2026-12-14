"use client";

import { ArrowDownLeft, ArrowUpRight, CalendarClock, Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { localToIso } from "@/components/forms/field-config";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { MANUAL_EVENTS, STATUSES, type Interview, type PipelineKind } from "@/lib/pipeline";
import { addCommunication, addEvent, addInterview, deleteCommunication, deleteRecord, removeInterview, setStatus } from "@/server/pipeline-actions";
import type { ActionResult } from "@/lib/action-result";
import { RecordForm } from "./record-form";

const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";
const textareaClass = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm";

function useRun() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult | void>, onOk?: () => void) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (!r) return;
      setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
      if (r.ok) onOk?.();
    });
  return { msg, pending, run, setMsg };
}

const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export function StatusControl({ id, kind, status }: { id: string; kind: PipelineKind; status: string }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-1">
      <label htmlFor="ws-status" className="text-sm font-medium">
        Status
      </label>
      <select id="ws-status" defaultValue={status} disabled={pending} onChange={(e) => run(() => setStatus(id, e.target.value))} className={selectClass}>
        {STATUSES[kind].map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      {msg && !msg.ok ? <p className="text-sm text-danger-600">{msg.text}</p> : null}
    </div>
  );
}

export function EditPanel({ kind, record }: { kind: PipelineKind; record: Record<string, unknown> & { id: string } }) {
  const [editing, setEditing] = useState(false);
  if (!editing)
    return (
      <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
        <Pencil aria-hidden /> Edit details
      </Button>
    );
  return <RecordForm kind={kind} record={record} onDone={() => setEditing(false)} />;
}

export function AddEventForm({ id, kind }: { id: string; kind: PipelineKind }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("");
  const [detail, setDetail] = useState("");
  const [when, setWhen] = useState("");
  const { msg, pending, run } = useRun();
  if (!open)
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Log something that happened
      </Button>
    );
  return (
    <form
      className="space-y-3 rounded-lg border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const label = MANUAL_EVENTS[kind].find((m) => m.value === type)?.label ?? "";
        run(() => addEvent(id, { event_type: type, title: label, detail, occurred_at: localToIso(when) }), () => {
          setOpen(false);
          setType("");
          setDetail("");
          setWhen("");
        });
      }}
    >
      {msg && !msg.ok ? <Alert tone="error">{msg.text}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ev-type" label="What happened?">
          <select id="ev-type" required value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
            <option value="">Choose…</option>
            {MANUAL_EVENTS[kind].map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="ev-when" label="When" hint="Leave blank for now.">
          <Input id="ev-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
      </div>
      <Field id="ev-detail" label="Details (optional)">
        <textarea id="ev-detail" rows={2} maxLength={5000} value={detail} onChange={(e) => setDetail(e.target.value)} className={textareaClass} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending} disabled={!type}>
          Add to timeline
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function Interviews({ id, kind, interviews }: { id: string; kind: PipelineKind; interviews: Interview[] }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ at: "", kind: kind === "employment" ? "Interview" : "Client call", location: "", notes: "" });
  const { msg, pending, run } = useRun();
  const now = new Date().toISOString();
  const word = kind === "employment" ? "interview" : "meeting";

  return (
    <div className="space-y-3">
      {interviews.length === 0 ? <p className="text-sm text-ink-soft">No {word}s yet.</p> : null}
      <ul className="space-y-2">
        {interviews.map((iv) => (
          <li key={iv.at} className={`flex items-start justify-between gap-3 rounded-lg border border-line p-3 text-sm ${iv.at < now ? "opacity-70" : ""}`}>
            <div className="flex gap-2">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-warning-900" aria-hidden />
              <div>
                <p className="font-medium">
                  {iv.kind} · {fmt(iv.at)}
                </p>
                {iv.location ? <p className="text-ink-soft">{iv.location}</p> : null}
                {iv.notes ? <p className="whitespace-pre-line text-ink-soft">{iv.notes}</p> : null}
              </div>
            </div>
            <Button variant="ghost" size="icon" aria-label={`Remove ${word}`} onClick={() => run(() => removeInterview(id, iv.at))}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      {open ? (
        <form
          className="space-y-3 rounded-lg border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addInterview(id, { ...form, at: localToIso(form.at) }), () => {
              setOpen(false);
              setForm({ ...form, at: "", location: "", notes: "" });
            });
          }}
        >
          {msg && !msg.ok ? <Alert tone="error">{msg.text}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="iv-at" label="Date and time">
              <Input id="iv-at" type="datetime-local" required value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} />
            </Field>
            <Field id="iv-kind" label="Type">
              <Input id="iv-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} placeholder="Phone screen, technical, final…" />
            </Field>
            <Field id="iv-loc" label="Where (optional)">
              <Input id="iv-loc" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Zoom link, office address…" />
            </Field>
            <Field id="iv-notes" label="Notes (optional)">
              <Input id="iv-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Who you're meeting, what to prepare" />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={pending}>
              Add {word}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Add {word}
        </Button>
      )}
    </div>
  );
}

type Comm = { id: string; direction: "inbound" | "outbound"; channel: string; counterpart_name: string | null; counterpart_email: string | null; subject: string | null; body: string | null; occurred_at: string };

export function Communications({ id, items }: { id: string; items: Comm[] }) {
  const [open, setOpen] = useState(false);
  const blank = { direction: "inbound", channel: "email", counterpart_name: "", counterpart_email: "", subject: "", body: "", occurred_at: "" };
  const [form, setForm] = useState(blank);
  const { msg, pending, run } = useRun();
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="space-y-3">
      {items.length === 0 ? <p className="text-sm text-ink-soft">No messages logged yet. Record emails, calls and messages here to keep everything in one place.</p> : null}
      <ul className="space-y-2">
        {items.map((c) => (
          <li key={c.id} className="rounded-lg border border-line p-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="flex items-center gap-1.5 font-medium">
                {c.direction === "inbound" ? <ArrowDownLeft className="size-4 text-success-600" aria-label="Received" /> : <ArrowUpRight className="size-4 text-brand-600" aria-label="Sent" />}
                {c.subject || `${c.channel[0]!.toUpperCase()}${c.channel.slice(1)} ${c.direction === "inbound" ? "from" : "to"} ${c.counterpart_name ?? "contact"}`}
              </p>
              <Button variant="ghost" size="icon" aria-label="Remove message" onClick={() => run(() => deleteCommunication(c.id, id))}>
                <Trash2 />
              </Button>
            </div>
            <p className="text-xs text-ink-faint">
              {c.direction === "inbound" ? "From" : "To"} {c.counterpart_name ?? c.counterpart_email ?? "contact"} · {c.channel} · {fmt(c.occurred_at)}
            </p>
            {c.body ? <p className="mt-2 whitespace-pre-line text-ink-soft">{c.body}</p> : null}
          </li>
        ))}
      </ul>
      {open ? (
        <form
          className="space-y-3 rounded-lg border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addCommunication(id, { ...form, occurred_at: localToIso(form.occurred_at) }), () => {
              setOpen(false);
              setForm(blank);
            });
          }}
        >
          {msg && !msg.ok ? <Alert tone="error">{msg.text}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="cm-dir" label="Direction">
              <select id="cm-dir" value={form.direction} onChange={set("direction")} className={selectClass}>
                <option value="inbound">Received</option>
                <option value="outbound">Sent</option>
              </select>
            </Field>
            <Field id="cm-ch" label="Channel">
              <select id="cm-ch" value={form.channel} onChange={set("channel")} className={selectClass}>
                {["email", "phone", "message", "meeting", "platform", "other"].map((c) => (
                  <option key={c} value={c}>
                    {c[0]!.toUpperCase() + c.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="cm-when" label="When" hint="Blank = now">
              <Input id="cm-when" type="datetime-local" value={form.occurred_at} onChange={set("occurred_at")} />
            </Field>
            <Field id="cm-name" label="Person">
              <Input id="cm-name" value={form.counterpart_name} onChange={set("counterpart_name")} />
            </Field>
            <Field id="cm-email" label="Their email">
              <Input id="cm-email" type="email" value={form.counterpart_email} onChange={set("counterpart_email")} />
            </Field>
            <Field id="cm-subject" label="Subject">
              <Input id="cm-subject" value={form.subject} onChange={set("subject")} />
            </Field>
          </div>
          <Field id="cm-body" label="Message or summary">
            <textarea id="cm-body" rows={4} value={form.body} onChange={set("body")} className={textareaClass} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={pending}>
              Log message
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Log a message or call
        </Button>
      )}
      {msg && !open && !msg.ok ? <p className="text-sm text-danger-600">{msg.text}</p> : null}
    </div>
  );
}

export function DeleteRecordButton({ id, noun }: { id: string; noun: string }) {
  const [confirming, setConfirming] = useState(false);
  const { msg, pending, run } = useRun();
  if (!confirming)
    return (
      <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        <Trash2 aria-hidden /> Delete {noun}
      </Button>
    );
  return (
    <div className="space-y-2">
      <p className="text-sm">Delete this {noun}? It will be removed from your boards and calendar.</p>
      {msg && !msg.ok ? <p className="text-sm text-danger-600">{msg.text}</p> : null}
      <div className="flex gap-2">
        <Button variant="danger" size="sm" loading={pending} onClick={() => run(() => deleteRecord(id))}>
          Delete
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
          Keep
        </Button>
      </div>
    </div>
  );
}
