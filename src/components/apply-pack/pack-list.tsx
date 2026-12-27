"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { CheckCircle2, FileText, X } from "lucide-react";
import { Alert } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import { startFromOpportunity } from "@/server/pipeline-actions";

export type PackCard = {
  id: string;
  title: string;
  company: string | null;
  place: string | null;
  score: number | null;
  kind: "employment" | "freelance";
  state: "new" | "ready" | "applied";
  recordId: string | null;
};

const SKIP_KEY = () => `ws_pack_skipped_${new Date().toISOString().slice(0, 10)}`;
const readSkipped = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SKIP_KEY()) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/** Today's pack: get each one ready in a click, then review and apply. */
export function PackList({ cards }: { cards: PackCard[] }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  useEffect(() => {
    const t = setTimeout(() => setSkipped(readSkipped()), 0);
    return () => clearTimeout(t);
  }, []);

  const shown = cards.filter((c) => !skipped.includes(c.id));
  const ready = shown.filter((c) => c.state !== "new").length;
  const applied = shown.filter((c) => c.state === "applied").length;
  const skip = (id: string) => {
    const next = [...skipped, id];
    setSkipped(next);
    try {
      localStorage.setItem(SKIP_KEY(), JSON.stringify(next));
    } catch {
      // Private browsing: skipping still works until they reload.
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold text-ink-soft">
        <span>
          <strong className="text-ink">{ready}</strong> of {shown.length} ready
        </span>
        <span>
          <strong className="text-ink">{applied}</strong> applied
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-50" aria-hidden>
        <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: shown.length ? `${(ready / shown.length) * 100}%` : 0 }} />
      </div>

      {error ? (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      ) : null}

      <ol className="mt-5 space-y-3">
        {shown.map((c, i) => {
          const base = c.kind === "freelance" ? "/freelance" : "/applications";
          return (
            <li key={c.id} className="rounded-3xl bg-surface p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-black text-brand-700">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <Link href={`/discover/${c.id}`} className="line-clamp-2 font-black leading-snug hover:underline">
                    {c.title}
                  </Link>
                  <p className="truncate text-sm font-bold text-ink-soft">{[c.company, c.place].filter(Boolean).join(" · ")}</p>
                </div>
                {c.score !== null ? (
                  <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-black", c.score >= 80 ? "bg-success-50 text-success-900" : "bg-sun text-sun-ink")}>{c.score}%</span>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 pl-11">
                {c.state === "applied" ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-black text-success-600">
                    <CheckCircle2 className="size-4" aria-hidden /> Applied
                  </span>
                ) : c.state === "ready" && c.recordId ? (
                  <>
                    <Link href={`${base}/${c.recordId}#ai`} className="inline-flex h-10 items-center rounded-full bg-brand-600 px-4 text-sm font-black text-white">
                      Review and apply
                    </Link>
                    <span className="text-xs font-bold text-success-600">CV ready</span>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      start(async () => {
                        setError(null);
                        setBusy(c.id);
                        const r = await startFromOpportunity(c.kind, c.id, null, c.kind === "freelance" ? "proposal" : "cv_tailoring");
                        if (r && !r.ok) setError(r.error ?? "Something went wrong.");
                        setBusy(null);
                      })
                    }
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-brand-600 px-4 text-sm font-black text-white disabled:opacity-60"
                  >
                    <FileText className="size-4" aria-hidden />
                    {busy === c.id ? "Opening…" : c.kind === "freelance" ? "Get my proposal ready" : "Get my CV ready"}
                  </button>
                )}
                {c.state !== "applied" ? (
                  <button type="button" onClick={() => skip(c.id)} className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-bold text-ink-soft hover:text-ink">
                    <X className="size-4" aria-hidden /> Skip today
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {!shown.length ? <p className="mt-6 rounded-3xl bg-surface p-5 text-sm text-ink-soft">You&apos;ve cleared today&apos;s pack. A new one is ready tomorrow.</p> : null}
    </div>
  );
}
