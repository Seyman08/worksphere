"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { STAGES, STAGE_KEYS } from "@/lib/hiring";
import { addNote, rateApplication, setStage, withdrawApplication } from "@/server/hiring/actions";
import { burstConfetti } from "@/components/motion/celebrate";
import { Msg, useRun } from "./use-run";

export function StagePicker({ appId, stage, disabled }: { appId: string; stage: string; disabled: boolean }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Stage" className="flex flex-wrap gap-1.5">
        {STAGE_KEYS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={disabled || pending}
            aria-pressed={s === stage}
            onClick={() => run(() => setStage(appId, s), () => s === "hired" && burstConfetti())}
            className={`rounded-full border px-3 py-1 text-sm transition-[color,background-color,border-color,transform] duration-200 active:scale-95 disabled:opacity-50 ${
              s === stage ? "animate-pop border-brand-600 bg-brand-600 text-white" : "border-line bg-surface hover:bg-muted"
            }`}
          >
            {STAGES[s]}
          </button>
        ))}
      </div>
      {disabled ? <p className="text-sm text-ink-soft">This applicant withdrew.</p> : null}
      <Msg msg={msg} />
    </div>
  );
}

export function RatingPicker({ appId, rating }: { appId: string; rating: number | null }) {
  const [value, setValue] = useState(rating);
  const [touched, setTouched] = useState(false);
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-1">
      <div role="group" aria-label="Your rating (only you see this)" className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" disabled={pending} aria-label={`${n} star${n > 1 ? "s" : ""}`} aria-pressed={value === n}
            onClick={() => { const next = value === n ? null : n; setValue(next); setTouched(true); run(() => rateApplication(appId, next)); }}
            className="rounded p-0.5 transition-transform duration-150 hover:scale-110 hover:bg-muted active:scale-90">
            <Star key={`${n}-${value !== null && n <= value}`} className={`size-5 ${value !== null && n <= value ? `${touched ? "animate-pop " : ""}fill-amber-400 text-amber-400` : "text-ink-faint"}`} style={{ animationDelay: `${(n - 1) * 40}ms` }} aria-hidden />
          </button>
        ))}
      </div>
      <Msg msg={msg} />
    </div>
  );
}

export function NoteForm({ appId }: { appId: string }) {
  const [body, setBody] = useState("");
  const { msg, pending, run } = useRun();
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => addNote(appId, body), () => setBody("")); }}>
      <textarea aria-label="Private note" rows={3} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder="Only you can see notes" className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
      <Button type="submit" size="sm" variant="secondary" loading={pending} disabled={!body.trim()}>Add note</Button>
      <Msg msg={msg} />
    </form>
  );
}

export function WithdrawButton({ appId }: { appId: string }) {
  const [sure, setSure] = useState(false);
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      {sure ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Withdraw your application? The employer will be told.</span>
          <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => withdrawApplication(appId))}>Withdraw</Button>
          <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Cancel</Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setSure(true)}>Withdraw application</Button>
      )}
      <Msg msg={msg} />
    </div>
  );
}
