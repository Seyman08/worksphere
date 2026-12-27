"use client";

import { Mic, Sparkles } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Alert } from "@/components/ui/form-controls";
import { runGeneration } from "@/server/ai/actions";

type Action = { kind: "cv_tailoring" | "cover_letter" | "proposal" | "interview_prep"; label: string; hint: string };

const EMPLOYMENT: Action[] = [
  { kind: "cv_tailoring", label: "Tailor my CV", hint: "Picks and re-words your real experience for this job." },
  { kind: "cover_letter", label: "Write a cover letter", hint: "Links 2–3 real things from your profile to the job." },
  { kind: "interview_prep", label: "Prepare for the interview", hint: "Likely questions with answer outlines from your experience." },
];
const FREELANCE: Action[] = [
  { kind: "proposal", label: "Write a proposal", hint: "Uses your real projects and the quote you've entered." },
  { kind: "interview_prep", label: "Prepare for the client call", hint: "Likely questions and what to ask them." },
];

/** Starts AI drafts for an application or project. Drafts appear below for review. */
export function AiPanel({
  applicationId,
  kind,
  variants,
  status,
}: {
  applicationId: string;
  kind: "employment" | "freelance";
  variants: { id: string; name: string; is_default: boolean }[];
  /** Why AI can't run, if it can't (not configured, not on plan, quota used). */
  status: { available: boolean; reason?: string; remaining?: number };
}) {
  const [variant, setVariant] = useState(variants.find((v) => v.is_default)?.id ?? "");
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const actions = kind === "employment" ? EMPLOYMENT : FREELANCE;
  const run = (k: Action["kind"]) => {
    setError(null);
    setRunning(k);
    start(async () => {
      const r = await runGeneration({ kind: k, applicationId, variantId: variant || null });
      setRunning(null);
      if (!r.ok) setError(r.error);
    });
  };

  // Opened from a job page's "Tailor my CV" (etc.) button: start that one now, once.
  useEffect(() => {
    if (!status.available) return;
    const url = new URL(window.location.href);
    const want = url.searchParams.get("ai");
    if (!want || !actions.some((a) => a.kind === want)) return;
    // Start just after the first paint, not during it, and only once.
    const t = setTimeout(() => {
      url.searchParams.delete("ai");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      run(want as Action["kind"]);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!status.available) return <Alert tone="info">{status.reason}</Alert>;

  return (
    <div className="space-y-4">
      {variants.length ? (
        <label className="block text-sm">
          <span className="font-medium">Use profile version</span>
          <select value={variant} onChange={(e) => setVariant(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm">
            <option value="">Full profile</option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {actions.map((a) => (
          <button
            key={a.kind}
            type="button"
            disabled={running !== null}
            onClick={() => run(a.kind)}
            className="rounded-lg border border-line bg-surface p-3 text-left transition-colors hover:border-brand-200 hover:bg-brand-50/40 disabled:opacity-60"
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Sparkles className={running === a.kind ? "size-4 animate-pulse text-brand-600" : "size-4 text-brand-600"} aria-hidden />
              {running === a.kind ? "Writing… (up to a minute)" : a.label}
            </span>
            <span className="mt-0.5 block text-xs text-ink-faint">{a.hint}</span>
          </button>
        ))}
      </div>
      {kind === "employment" ? (
        <a href={`/interview-coach?app=${applicationId}`} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface p-3 text-sm font-medium transition-colors hover:border-brand-200 hover:bg-brand-50/40">
          <Mic className="size-4 text-brand-600" aria-hidden /> Practise the interview out loud
          <span className="ml-auto text-xs text-ink-faint">Interview coach</span>
        </a>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      <p className="text-xs text-ink-faint">
        AI drafts are built only from your profile and this {kind === "employment" ? "job" : "project"}, and nothing is sent anywhere. You review and approve everything.
        {status.remaining !== undefined ? ` ${status.remaining} generations left this month.` : ""}
      </p>
      {running ? <span className="sr-only" role="status">Generating, please wait.</span> : null}
    </div>
  );
}
