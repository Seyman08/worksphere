"use client";

import { Check, FileUp } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { readCv } from "@/server/cv-import/actions";
import type { CvProfile } from "@/server/cv-import/parse";
import { uploadDocument } from "@/server/documents/actions";

/**
 * First step of sign-up: upload a CV. We read it to fill in the form and the
 * profile (so the first Home already shows good matches), and keep the file
 * in Documents, ready for applying. Skippable.
 */
export function CvStep({ found, add, onAdd, onRead }: { found: CvProfile | null; add: boolean; onAdd: (v: boolean) => void; onRead: (p: CvProfile) => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const read = () => {
    const file = input.current?.files?.[0];
    if (!file) return setError("Choose your CV first.");
    start(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("file", file);
      const keep = new FormData();
      keep.set("file", file);
      keep.set("kind", "cv");
      keep.set("name", "My CV");
      keep.set("stay", "1");
      const [r, stored] = await Promise.all([readCv(fd), uploadDocument(keep).catch(() => null)]);
      setSaved(Boolean(stored?.ok));
      if (!r.ok || !r.data) return setError(r.ok ? "We couldn't read that CV." : r.message);
      onRead(r.data.profile);
    });
  };

  if (found) {
    const parts = [
      found.skills.length ? `${found.skills.length} skill${found.skills.length === 1 ? "" : "s"}` : null,
      found.experiences.length ? `${found.experiences.length} job${found.experiences.length === 1 ? "" : "s"}` : null,
      found.educations.length ? `${found.educations.length} qualification${found.educations.length === 1 ? "" : "s"}` : null,
    ].filter(Boolean);
    return (
      <div className="rounded-3xl bg-success-50 p-4 text-success-900 sm:p-5">
        <p className="flex items-center gap-2 text-sm font-black">
          <Check className="size-4" aria-hidden /> Read your CV{parts.length ? `: ${parts.join(", ")}` : ""}.
        </p>
        <p className="mt-1 text-sm">We&apos;ve filled in your headline and roles below. Check them, then continue.{saved ? " Your CV is saved in Documents for applying." : ""}</p>
        {parts.length ? (
          <label className="mt-2 flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={add} onChange={(e) => onAdd(e.target.checked)} className="size-4 accent-success-600" />
            Add these to my profile
          </label>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-brand-50 p-4 sm:p-5">
      <p className="text-sm font-black text-brand-700">Start with your CV (recommended)</p>
      <p className="mt-1 text-sm text-ink-soft">PDF or Word, up to 4 MB. We&apos;ll read your roles, skills, jobs and education for you.</p>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          ref={input}
          type="file"
          aria-label="Your CV"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="block w-full min-w-0 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-surface file:px-4 file:py-2 file:font-extrabold file:text-brand-700"
          onChange={() => setError(null)}
        />
        <Button type="button" onClick={read} loading={pending} className="shrink-0">
          <FileUp aria-hidden /> {pending ? "Reading your CV…" : "Read my CV"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-ink-faint">No CV to hand? Skip this and fill in the boxes below.</p>
    </div>
  );
}
