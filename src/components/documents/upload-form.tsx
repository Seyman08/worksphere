"use client";

import { Upload } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { DOCUMENT_KINDS } from "@/lib/validation/documents";
import { uploadDocument, uploadNewVersion } from "@/server/documents/actions";

const MAX = 4 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/png,image/jpeg";
const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";

function sizeError(file: File | undefined): string | null {
  if (!file) return "Choose a file.";
  if (file.size > MAX) return "Files can be up to 4 MB.";
  return null;
}

/** New document: file plus type, name and tags. */
export function UploadForm({ variants, defaultKind = "cv" }: { variants: { id: string; name: string }[]; defaultKind?: keyof typeof DOCUMENT_KINDS }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const problem = sizeError(fileRef.current?.files?.[0]);
        if (problem) return setError(problem);
        setError(null);
        start(async () => {
          const r = await uploadDocument(data);
          if (r && !r.ok) setError(r.error);
        });
      }}
    >
      {error ? <Alert tone="error">{error}</Alert> : null}
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-center hover:border-brand-200 hover:bg-brand-50/40">
        <Upload className="size-6 text-brand-600" aria-hidden />
        <span className="text-sm font-medium">{fileName || "Choose a file"}</span>
        <span className="text-xs text-ink-faint">PDF, Word (.docx), text, PNG or JPEG · up to 4 MB · stored privately</span>
        <input
          ref={fileRef}
          type="file"
          name="file"
          accept={ACCEPT}
          required
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            setFileName(f?.name ?? "");
            setError(sizeError(f));
          }}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="up-kind" label="Type">
          <select id="up-kind" name="kind" defaultValue={defaultKind} className={selectClass}>
            {Object.entries(DOCUMENT_KINDS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field id="up-name" label="Name" hint="Leave blank to use the file name.">
          <Input id="up-name" name="name" maxLength={200} placeholder="e.g. Marketing CV 2026" />
        </Field>
        <Field id="up-role" label="Target role (optional)">
          <Input id="up-role" name="target_role" maxLength={200} placeholder="e.g. Social media manager" />
        </Field>
        <Field id="up-tags" label="Tags (optional)" hint="Separate with commas.">
          <Input id="up-tags" name="tags" placeholder="UK, marketing" />
        </Field>
        {variants.length ? (
          <Field id="up-variant" label="Profile version (optional)">
            <select id="up-variant" name="profile_variant_id" defaultValue="" className={selectClass}>
              <option value="">None</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
      <Button type="submit" loading={pending}>
        Upload
      </Button>
    </form>
  );
}

/** Adds a new version to an existing document. */
export function NewVersionForm({ documentId }: { documentId: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const problem = sizeError(fileRef.current?.files?.[0]);
        if (problem) return setMsg({ ok: false, text: problem });
        const data = new FormData(e.currentTarget);
        start(async () => {
          const r = await uploadNewVersion(documentId, data);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Uploaded." } : { ok: false, text: r.error });
          if (r.ok && fileRef.current) fileRef.current.value = "";
        });
      }}
    >
      <input ref={fileRef} type="file" name="file" accept={ACCEPT} required aria-label="New version file" className="max-w-full text-sm file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2 file:py-1" />
      <Button type="submit" size="sm" variant="secondary" loading={pending}>
        Upload new version
      </Button>
      {msg ? <span className={msg.ok ? "text-sm text-success-600" : "text-sm text-danger-600"}>{msg.text}</span> : null}
    </form>
  );
}
