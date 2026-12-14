"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { ConfiguredFields } from "@/components/forms/configured-fields";
import { toFormValues } from "@/components/forms/field-config";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { RECORD_SCHEMAS, type RecordKind } from "@/lib/validation/profile";
import { deleteRecord, saveRecord } from "./actions";
import { RECORD_FIELDS, RECORD_META } from "./profile-fields";

export type RecordRow = Record<string, unknown> & { id: string };

function formatMonth(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}

function range(start: unknown, end: unknown, current: unknown) {
  const s = formatMonth(start);
  const e = current ? "Present" : formatMonth(end);
  if (!s && !e) return null;
  return [s, e].filter(Boolean).join(" – ");
}

function Summary({ kind, row }: { kind: RecordKind; row: RecordRow }) {
  const str = (k: string) => (typeof row[k] === "string" ? (row[k] as string) : "");
  const arr = (k: string) => (Array.isArray(row[k]) ? (row[k] as string[]) : []);
  const link = str("credential_url") || str("project_url");

  const [title, subtitle, dates, extra] =
    kind === "experience"
      ? [str("job_title"), [str("organisation"), str("location_text")].filter(Boolean).join(" · "), range(row.start_date, row.end_date, row.is_current), arr("skills_used").join(", ")]
      : kind === "education"
        ? [[str("qualification"), str("field_of_study")].filter(Boolean).join(", "), [str("institution"), str("grade")].filter(Boolean).join(" · "), range(row.start_date, row.completion_date, row.is_current), ""]
        : kind === "certification"
          ? [str("name"), str("issuer"), [formatMonth(row.issue_date), row.expiry_date ? `expires ${formatMonth(row.expiry_date)}` : null].filter(Boolean).join(", "), ""]
          : [str("title"), str("role"), null, arr("technologies").join(", ")];

  return (
    <div className="min-w-0">
      <p className="font-medium">{title}</p>
      {subtitle ? <p className="text-sm text-ink-soft">{subtitle}</p> : null}
      {dates ? <p className="text-sm text-ink-faint">{dates}</p> : null}
      {extra ? <p className="mt-1 truncate text-sm text-ink-faint">{extra}</p> : null}
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
          View link <ExternalLink className="size-3" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}

function RecordForm({ kind, row, onDone }: { kind: RecordKind; row: RecordRow | null; onDone: () => void }) {
  const fields = RECORD_FIELDS[kind];
  const form = useForm<Record<string, unknown>>({
    resolver: zodResolver(RECORD_SCHEMAS[kind].schema as never),
    defaultValues: toFormValues(fields, row),
  });
  const { status, pending, run } = useActionForm(form);

  return (
    <form
      noValidate
      className="space-y-5 rounded-lg border border-brand-200 bg-brand-50/40 p-4"
      onSubmit={form.handleSubmit(() => run(() => saveRecord(kind, row?.id ?? null, form.getValues()), onDone))}
    >
      {status?.tone === "error" ? <Alert tone="error">{status.text}</Alert> : null}
      <ConfiguredFields fields={fields} register={form.register} errors={form.formState.errors} idPrefix={`${kind}-${row?.id ?? "new"}`} />
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>
          {row ? "Save changes" : "Add"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DeleteButton({ kind, id }: { kind: RecordKind; id: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!confirming)
    return (
      <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setConfirming(true)}>
        <Trash2 />
      </Button>
    );
  return (
    <div className="flex items-center gap-2">
      {error ? <span className="text-sm text-danger-600">{error}</span> : null}
      <Button
        variant="danger"
        size="sm"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await deleteRecord(kind, id);
            if (!r.ok) setError(r.error);
          })
        }
      >
        Delete
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Keep
      </Button>
    </div>
  );
}

/** A list of records (experience, education, …) with add, edit and delete. */
export function RecordSection({ kind, rows }: { kind: RecordKind; rows: RecordRow[] }) {
  const meta = RECORD_META[kind];
  const [editing, setEditing] = useState<string | "new" | null>(null);

  return (
    <Card id={kind} className="scroll-mt-20">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{meta.title}</CardTitle>
          <CardDescription>{meta.description}</CardDescription>
        </div>
        {editing !== "new" ? (
          <Button variant="secondary" size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> {meta.addLabel}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {editing === "new" ? <RecordForm kind={kind} row={null} onDone={() => setEditing(null)} /> : null}
        {rows.length === 0 && editing !== "new" ? <p className="text-sm text-ink-soft">{meta.empty}</p> : null}
        <ul className="divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id} className="py-3 first:pt-0 last:pb-0">
              {editing === row.id ? (
                <RecordForm kind={kind} row={row} onDone={() => setEditing(null)} />
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <Summary kind={kind} row={row} />
                  <div className="flex shrink-0 items-center">
                    <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(row.id)}>
                      <Pencil />
                    </Button>
                    <DeleteButton kind={kind} id={row.id} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
