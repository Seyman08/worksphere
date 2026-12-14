"use client";

import Link from "next/link";
import { Download, Paperclip, X } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { attachToRecord, detachFromRecord, getDownloadUrl } from "@/server/documents/actions";

export type AttachableDoc = { versionId: string; name: string; kind: string; version: number };
export type Attachment = { versionId: string; name: string; purpose: string; fileName: string; documentId: string };

const PURPOSES = { cv: "CV", cover_letter: "Cover letter", proposal: "Proposal", portfolio: "Portfolio", attachment: "Other" } as const;

export async function openFile(versionId: string, inline = false) {
  const r = await getDownloadUrl(versionId, inline);
  if (r.ok && r.data) window.open(r.data.url, "_blank", "noopener,noreferrer");
  return r;
}

export function Attachments({ applicationId, attached, library }: { applicationId: string; attached: Attachment[]; library: AttachableDoc[] }) {
  const ids = new Set(attached.map((a) => a.versionId));
  const options = library.filter((d) => !ids.has(d.versionId));
  const [choice, setChoice] = useState(options[0]?.versionId ?? "");
  const [purpose, setPurpose] = useState<keyof typeof PURPOSES>("cv");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "Something went wrong."));
    });

  return (
    <div className="space-y-3 text-sm">
      {attached.length ? (
        <ul className="space-y-2">
          {attached.map((a) => (
            <li key={a.versionId} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
              <div className="min-w-0">
                <Link href={`/documents/${a.documentId}`} className="block truncate font-medium hover:underline">
                  {a.name}
                </Link>
                <span className="text-xs text-ink-faint">
                  {PURPOSES[a.purpose as keyof typeof PURPOSES] ?? a.purpose} · {a.fileName}
                </span>
              </div>
              <div className="flex shrink-0">
                <button type="button" aria-label={`Download ${a.name}`} className="rounded p-1.5 text-ink-faint hover:bg-muted hover:text-ink" onClick={() => run(() => openFile(a.versionId))}>
                  <Download className="size-4" />
                </button>
                <button type="button" aria-label={`Remove ${a.name}`} disabled={pending} className="rounded p-1.5 text-ink-faint hover:bg-muted hover:text-danger-600" onClick={() => run(() => detachFromRecord(applicationId, a.versionId))}>
                  <X className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-faint">Nothing attached yet. Attach the exact CV version you sent so you always know what they saw.</p>
      )}

      {options.length ? (
        <div className="flex flex-col gap-2">
          <select aria-label="Document to attach" value={choice} onChange={(e) => setChoice(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2">
            {options.map((d) => (
              <option key={d.versionId} value={d.versionId}>
                {d.name} (v{d.version})
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <select aria-label="Used as" value={purpose} onChange={(e) => setPurpose(e.target.value as keyof typeof PURPOSES)} className="h-9 flex-1 rounded-lg border border-line bg-surface px-2">
              {Object.entries(PURPOSES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" loading={pending} disabled={!choice} onClick={() => run(() => attachToRecord({ application_id: applicationId, document_version_id: choice, purpose }))}>
              <Paperclip aria-hidden /> Attach
            </Button>
          </div>
        </div>
      ) : (
        <Link href="/documents" className="text-brand-700 hover:underline">
          Upload documents
        </Link>
      )}
      {error ? <p className="text-danger-600">{error}</p> : null}
    </div>
  );
}
