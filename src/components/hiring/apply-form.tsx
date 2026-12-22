"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DraftNote } from "@/components/ui/draft-note";
import { Field, Input } from "@/components/ui/form-controls";
import { useDraft } from "@/lib/hooks/use-draft";
import { applyToPost } from "@/server/hiring/actions";
import { Msg, useRun } from "./use-run";

type Option = { value: string; label: string };
type Question = { id: string; prompt: string; kind: "text" | "yes_no"; required: boolean };

const select = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";
const area = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm aria-[invalid=true]:border-danger-500";

export function ApplyForm({
  postId,
  jobTitle,
  cvs,
  preferredCv,
  coverLetter,
  proposals,
  questions,
  currencies,
  defaultCurrency,
}: {
  postId: string;
  jobTitle?: string;
  cvs: Option[];
  preferredCv: string | null;
  coverLetter: "off" | "optional" | "required";
  proposals: boolean;
  questions: Question[];
  currencies: Option[];
  defaultCurrency: string;
}) {
  const router = useRouter();
  const [cv, setCv] = useState(preferredCv ?? cvs[0]?.value ?? "");
  const [letter, setLetter] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [days, setDays] = useState("");
  const [proposal, setProposal] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const { msg, setMsg, pending, run } = useRun();
  const err = (k: string) => errors[k]?.[0];

  // Saved as you type, so you can finish it later (on any device).
  type Draft = { cv: string; letter: string; answers: Record<string, string>; amount: string; currency: string; days: string; proposal: string };
  const blank = (d: Draft) => !d.letter.trim() && !d.proposal.trim() && !d.amount && !d.days && !Object.values(d.answers).some((a) => a.trim());
  const draft = useDraft<Draft>({
    key: `apply:${postId}`,
    title: `Applying: ${jobTitle ?? "a job on Worksphere"}`,
    value: { cv, letter, answers, amount, currency, days, proposal },
    isEmpty: blank,
    restore: (d) => {
      if (d.cv && (!cvs.length || cvs.some((c) => c.value === d.cv))) setCv(d.cv);
      setLetter(d.letter ?? "");
      setAnswers(d.answers ?? {});
      setAmount(d.amount ?? "");
      if (d.currency) setCurrency(d.currency);
      setDays(d.days ?? "");
      setProposal(d.proposal ?? "");
    },
  });

  const submit = () => {
    const missing = questions.filter((q) => q.required && !(answers[q.id] ?? "").trim());
    if (missing.length) {
      setMsg({ ok: false, text: "Answer all the required questions." });
      return;
    }
    run(
      async () => {
        const r = await applyToPost({
          post_id: postId,
          cv_version_id: cv,
          cover_letter: letter,
          answers: questions.map((q) => ({ question_id: q.id, answer: answers[q.id] ?? "" })),
          proposal_amount: proposals ? amount : null,
          proposal_currency: proposals ? currency : null,
          proposal_days: proposals ? days : null,
          proposal_text: proposals ? proposal : null,
        });
        setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
        return r;
      },
      (r) => {
        if (r.ok && r.data) {
          draft.discard();
          router.push(`/applications/direct/${r.data.id}?sent=1`);
        }
      },
    );
  };

  return (
    <form noValidate className="space-y-6" onSubmit={(e) => { e.preventDefault(); setMsg(null); submit(); }}>
      <DraftNote restoredAt={draft.restoredAt} savedAt={draft.savedAt} />
      <Field id="a-cv" label="CV" hint={cvs.length ? "Pick one of your CVs." : undefined}>
        {cvs.length ? (
          <select id="a-cv" className={select} value={cv} onChange={(e) => setCv(e.target.value)}>
            <option value="">Don&apos;t attach a CV</option>
            {cvs.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        ) : (
          <p className="text-sm text-ink-soft">
            You have no CVs yet. <Link href="/documents" className="text-brand-700 underline">Upload one in Documents</Link>, then come back. You can still apply with just your profile.
          </p>
        )}
      </Field>

      {coverLetter !== "off" ? (
        <Field id="a-letter" label={`Cover letter${coverLetter === "optional" ? " (optional)" : ""}`} error={err("cover_letter")}>
          <textarea id="a-letter" rows={8} maxLength={10000} className={area} value={letter} onChange={(e) => setLetter(e.target.value)} aria-invalid={Boolean(err("cover_letter"))} />
        </Field>
      ) : null}

      {proposals ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Your proposal</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="a-amount" label="Your price" error={err("proposal_amount")}>
              <Input id="a-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={Boolean(err("proposal_amount"))} />
            </Field>
            <Field id="a-currency" label="Currency">
              <select id="a-currency" className={select} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {currencies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </Field>
            <Field id="a-days" label="Delivery (days)" error={err("proposal_days")}>
              <Input id="a-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-invalid={Boolean(err("proposal_days"))} />
            </Field>
          </div>
          <Field id="a-proposal" label="How you'd do it (optional)">
            <textarea id="a-proposal" rows={5} maxLength={10000} className={area} value={proposal} onChange={(e) => setProposal(e.target.value)} />
          </Field>
        </fieldset>
      ) : null}

      {questions.length ? (
        <fieldset className="space-y-4">
          <legend className="text-sm font-semibold">The employer&apos;s questions</legend>
          {questions.map((q) => (
            <div key={q.id} className="space-y-1.5">
              <p className="text-sm font-medium" id={`q-${q.id}`}>{q.prompt}{q.required ? <span className="text-danger-600"> *</span> : <span className="text-ink-faint"> (optional)</span>}</p>
              {q.kind === "yes_no" ? (
                <div role="radiogroup" aria-labelledby={`q-${q.id}`} className="flex gap-4 text-sm">
                  {["yes", "no"].map((a) => (
                    <label key={a} className="flex items-center gap-1.5">
                      <input type="radio" name={`q-${q.id}`} value={a} checked={answers[q.id] === a} className="size-4 accent-brand-600"
                        onChange={() => setAnswers((p) => ({ ...p, [q.id]: a }))} />
                      {a === "yes" ? "Yes" : "No"}
                    </label>
                  ))}
                </div>
              ) : (
                <textarea aria-labelledby={`q-${q.id}`} rows={3} maxLength={3000} className={area} value={answers[q.id] ?? ""}
                  onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))} />
              )}
            </div>
          ))}
        </fieldset>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}>Send application</Button>
        <Msg msg={msg} />
      </div>
      <p className="text-xs text-ink-faint">The employer will see your name, email, headline, location, phone, summary and skills from your profile, plus what you send here.</p>
    </form>
  );
}
