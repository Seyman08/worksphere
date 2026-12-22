"use client";

import { FileText, MessagesSquare, PenLine, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/form-controls";
import { startFromOpportunity, type AiStart } from "@/server/pipeline-actions";

/**
 * One click from a job: tracks it (if it isn't already) and opens the AI tool
 * on that application, which starts writing straight away.
 */
export function AiQuickStart({ opportunityId, freelance, savedId }: { opportunityId: string; freelance: boolean; savedId: string | null }) {
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<AiStart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const items: { kind: AiStart; label: string; icon: typeof FileText }[] = freelance
    ? [
        { kind: "proposal", label: "Write my proposal", icon: PenLine },
        { kind: "interview_prep", label: "Prepare for the client call", icon: MessagesSquare },
      ]
    : [
        { kind: "cv_tailoring", label: "Tailor my CV", icon: FileText },
        { kind: "cover_letter", label: "Write my cover letter", icon: PenLine },
        { kind: "interview_prep", label: "Interview prep", icon: MessagesSquare },
      ];
  return (
    <div className="rounded-3xl bg-brand-50 p-4">
      <p className="flex items-center gap-1.5 text-sm font-black text-brand-700">
        <Sparkles className="size-4" aria-hidden /> Get ready for this {freelance ? "project" : "job"}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {items.map((i) => (
          <button
            key={i.kind}
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                setWhich(i.kind);
                const r = await startFromOpportunity(freelance ? "freelance" : "employment", opportunityId, savedId, i.kind);
                if (r && !r.ok) setError(r.error ?? "Something went wrong.");
                setWhich(null);
              })
            }
            className="inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-extrabold text-ink shadow-sm transition-transform active:scale-95 disabled:opacity-60"
          >
            <i.icon className="size-4 text-brand-600" aria-hidden />
            {pending && which === i.kind ? "Opening…" : i.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-soft">Uses only what&apos;s in your profile. You check everything before using it.</p>
      {error ? <Alert tone="error" className="mt-2">{error}</Alert> : null}
    </div>
  );
}
