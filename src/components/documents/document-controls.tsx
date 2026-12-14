"use client";

import { Download, Eye, Sparkles, Star, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import type { ActionResult } from "@/lib/action-result";
import { DOCUMENT_KINDS } from "@/lib/validation/documents";
import { runGeneration } from "@/server/ai/actions";
import { deleteDocument, deleteVersion, setPreferredCv, updateDocument } from "@/server/documents/actions";
import { openFile } from "./attachments";

function useRun() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown> | void>) =>
    start(async () => {
      const r = await fn();
      if (r) setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
    });
  return { msg, pending, run };
}

const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";

export function DocumentDetailsForm({
  doc,
  variants,
}: {
  doc: { id: string; name: string; kind: string; description: string | null; tags: string[]; target_role: string | null; profile_variant_id: string | null };
  variants: { id: string; name: string }[];
}) {
  const { msg, pending, run } = useRun();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() =>
          updateDocument(doc.id, {
            name: f.get("name"),
            kind: f.get("kind"),
            description: String(f.get("description") ?? ""),
            tags: String(f.get("tags") ?? ""),
            target_role: f.get("target_role"),
            profile_variant_id: f.get("profile_variant_id") ?? "",
          }),
        );
      }}
    >
      {msg ? <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="d-name" label="Name">
          <Input id="d-name" name="name" defaultValue={doc.name} required maxLength={200} />
        </Field>
        <Field id="d-kind" label="Type">
          <select id="d-kind" name="kind" defaultValue={doc.kind} className={selectClass}>
            {Object.entries(DOCUMENT_KINDS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field id="d-role" label="Target role">
          <Input id="d-role" name="target_role" defaultValue={doc.target_role ?? ""} maxLength={200} />
        </Field>
        <Field id="d-tags" label="Tags" hint="Separate with commas.">
          <Input id="d-tags" name="tags" defaultValue={doc.tags.join(", ")} />
        </Field>
        <Field id="d-variant" label="Profile version">
          <select id="d-variant" name="profile_variant_id" defaultValue={doc.profile_variant_id ?? ""} className={selectClass}>
            <option value="">None</option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="d-desc" label="Notes">
        <textarea id="d-desc" name="description" defaultValue={doc.description ?? ""} rows={3} maxLength={1000} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
      </Field>
      <Button type="submit" size="sm" loading={pending}>
        Save details
      </Button>
    </form>
  );
}

export function VersionRow({
  version,
  isCurrent,
  canDelete,
}: {
  version: { id: string; version_number: number; file_name: string; size: string; created: string; origin: string; extraction_status: string | null; mime_type: string };
  isCurrent: boolean;
  canDelete: boolean;
}) {
  const { msg, pending, run } = useRun();
  const previewable = version.mime_type === "application/pdf" || version.mime_type.startsWith("image/") || version.mime_type.startsWith("text/");
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-medium">
          v{version.version_number} · {version.file_name}
          {isCurrent ? <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-xs text-brand-700">Current</span> : null}
          {version.origin === "ai_generated" ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">AI-assisted</span> : null}
        </p>
        <p className="text-xs text-ink-faint">
          {version.size} · {version.created}
          {version.extraction_status === "failed" || version.extraction_status === "empty"
            ? " · text couldn't be read (scanned PDF?), so AI analysis won't work on this one"
            : version.extraction_status === "unsupported"
              ? " · images can't be analysed"
              : ""}
        </p>
        {msg && !msg.ok ? <p className="text-xs text-danger-600">{msg.text}</p> : null}
      </div>
      <div className="flex gap-1">
        {previewable ? (
          <Button size="sm" variant="ghost" onClick={() => run(() => openFile(version.id, true))}>
            <Eye aria-hidden /> Preview
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => run(() => openFile(version.id))}>
          <Download aria-hidden /> Download
        </Button>
        {canDelete ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            aria-label={`Delete version ${version.version_number}`}
            onClick={() => {
              if (confirm(`Delete version ${version.version_number}? This can't be undone.`)) run(() => deleteVersion(version.id));
            }}
          >
            <Trash2 aria-hidden />
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function PreferredButton({ id, preferred }: { id: string; preferred: boolean }) {
  const { msg, pending, run } = useRun();
  if (preferred)
    return (
      <span className="inline-flex items-center gap-1 text-sm text-brand-700">
        <Star className="size-4 fill-current" aria-hidden /> Your preferred CV
      </span>
    );
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => setPreferredCv(id))}>
        <Star aria-hidden /> Make preferred CV
      </Button>
      {msg && !msg.ok ? <span className="text-sm text-danger-600">{msg.text}</span> : null}
    </span>
  );
}

export function DeleteDocumentButton({ id }: { id: string }) {
  const { msg, pending, run } = useRun();
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        className="text-danger-600"
        loading={pending}
        onClick={() => {
          if (confirm("Delete this document and every version of it? Applications it was attached to will lose the attachment. This can't be undone.")) run(() => deleteDocument(id));
        }}
      >
        <Trash2 aria-hidden /> Delete document
      </Button>
      {msg && !msg.ok ? <p className="text-sm text-danger-600">{msg.text}</p> : null}
    </div>
  );
}

export function AnalyseCv({ versionId, applications, status }: { versionId: string; applications: { id: string; label: string }[]; status: { available: boolean; reason?: string } }) {
  const [compare, setCompare] = useState("");
  const { msg, pending, run } = useRun();
  if (!status.available) return <Alert tone="info">{status.reason}</Alert>;
  return (
    <div className="space-y-3 text-sm">
      {applications.length ? (
        <label className="block">
          <span className="font-medium">Compare with a job (optional)</span>
          <select value={compare} onChange={(e) => setCompare(e.target.value)} className={`${selectClass} mt-1`}>
            <option value="">Just review my CV</option>
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button size="sm" loading={pending} onClick={() => run(() => runGeneration({ kind: "cv_analysis", documentVersionId: versionId, applicationId: compare || null }))}>
        <Sparkles aria-hidden /> {pending ? "Reading your CV…" : "Analyse this CV"}
      </Button>
      {msg && !msg.ok ? <Alert tone="error">{msg.text}</Alert> : null}
    </div>
  );
}
