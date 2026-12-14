"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { localToIso } from "@/components/forms/field-config";
import { REMINDER_KINDS } from "@/lib/validation/reminders";
import { createReminder } from "@/server/reminders/actions";

const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";

/** Default: tomorrow at 9:00 in the browser's time zone, as a datetime-local value. */
function tomorrowNine(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ReminderForm({
  records = [],
  applicationId,
  compact = false,
}: {
  records?: { id: string; label: string }[];
  /** Fixed record (from an application page). */
  applicationId?: string;
  compact?: boolean;
}) {
  const [due, setDue] = useState(tomorrowNine);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        start(async () => {
          const r = await createReminder({
            title: f.get("title"),
            due_at: localToIso(due),
            kind: f.get("kind") ?? "custom",
            notes: String(f.get("notes") ?? ""),
            application_id: applicationId ?? f.get("application_id") ?? "",
          });
          if (r.ok) {
            form.reset();
            setDue(tomorrowNine());
            setErrors({});
            setMsg({ ok: true, text: r.message ?? "Added." });
          } else {
            setErrors(r.fieldErrors ?? {});
            setMsg({ ok: false, text: r.error });
          }
        });
      }}
    >
      {msg ? <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert> : null}
      <Field id="rem-title" label="Remind me to" error={errors.title?.[0]}>
        <Input id="rem-title" name="title" required maxLength={200} placeholder="e.g. Email Sarah about the interview" />
      </Field>
      <div className={compact ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
        <Field id="rem-due" label="When" error={errors.due_at?.[0]} hint="In your time zone.">
          <Input id="rem-due" type="datetime-local" required value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field id="rem-kind" label="Type">
          <select id="rem-kind" name="kind" defaultValue="custom" className={selectClass}>
            {Object.entries(REMINDER_KINDS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!applicationId && records.length ? (
        <Field id="rem-app" label="About (optional)">
          <select id="rem-app" name="application_id" defaultValue="" className={selectClass}>
            <option value="">Nothing in particular</option>
            {records.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {compact ? null : (
        <Field id="rem-notes" label="Notes (optional)">
          <textarea id="rem-notes" name="notes" rows={2} maxLength={2000} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
        </Field>
      )}
      <Button type="submit" size="sm" loading={pending}>
        Add reminder
      </Button>
    </form>
  );
}
