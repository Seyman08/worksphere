"use client";

import { LocalTime } from "@/components/motion/local-time";
import { AlertTriangle, Check, Copy, FileDown, Sparkles, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import type { ActionResult } from "@/lib/action-result";
import { KIND_LABELS, type GenerationKind } from "@/lib/ai-labels";
import { cn } from "@/lib/utils";
import { addSkillsToProfile, approveGeneration, discardGeneration, exportCvToDocuments } from "@/server/ai/actions";
import type { TailoredCv } from "@/server/ai/generators";

export type Generation = {
  id: string;
  kind: GenerationKind;
  status: "draft" | "approved" | "discarded" | "failed" | "pending";
  output: string | null;
  output_structured: Record<string, unknown> | null;
  warnings: { kind: string; detail: string }[];
  created_at: string;
  model: string;
};


const textareaClass = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed";

function useRun() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown> | void>) =>
    start(async () => {
      const r = await fn();
      if (r) setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
    });
  return { msg, pending, run };
}

function CvEditor({ cv, readOnly, onChange }: { cv: TailoredCv; readOnly: boolean; onChange: (cv: TailoredCv) => void }) {
  return (
    <div className="space-y-4 rounded-lg border border-line bg-surface p-4 text-sm">
      <div>
        <p className="text-lg font-semibold">{cv.name}</p>
        <p className="text-ink-faint">{cv.contact}</p>
      </div>
      <label className="block">
        <span className="text-xs font-medium text-ink-faint">Headline</span>
        <input readOnly={readOnly} value={cv.headline} onChange={(e) => onChange({ ...cv, headline: e.target.value })} maxLength={200} className={cn(textareaClass, "mt-1 font-medium")} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-ink-faint">Summary</span>
        <textarea readOnly={readOnly} value={cv.summary} onChange={(e) => onChange({ ...cv, summary: e.target.value })} rows={4} maxLength={1500} className={cn(textareaClass, "mt-1")} />
      </label>
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Experience</p>
        {cv.experience.map((e, i) => (
          <div key={e.id}>
            <p className="font-medium">
              {e.job_title}, {e.organisation}
            </p>
            <p className="text-xs text-ink-faint">
              {e.dates}
              {e.location ? ` · ${e.location}` : ""} · from your profile, can&apos;t be changed here
            </p>
            <textarea
              readOnly={readOnly}
              aria-label={`Bullet points for ${e.job_title}, one per line`}
              value={e.bullets.map((b) => b.text).join("\n")}
              onChange={(ev) => {
                const next = [...cv.experience];
                next[i] = { ...e, bullets: ev.target.value.split("\n").map((text) => ({ text, check: [] })) };
                onChange({ ...cv, experience: next });
              }}
              rows={Math.max(3, e.bullets.length + 1)}
              className={cn(textareaClass, "mt-1")}
            />
            {e.bullets.some((b) => b.check.length) ? (
              <p className="mt-1 text-xs text-warning-900">Check the highlighted figures: {e.bullets.flatMap((b) => b.check).join(", ")} aren&apos;t in your profile for this role.</p>
            ) : null}
          </div>
        ))}
      </div>
      {cv.skills.length ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Skills</p>
          <p>{cv.skills.join(" · ")}</p>
        </div>
      ) : null}
      {cv.education.length ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Education</p>
          {cv.education.map((e) => (
            <p key={`${e.qualification}${e.institution}`}>
              {e.qualification}, {e.institution}
              {e.detail ? <span className="text-ink-faint"> · {e.detail}</span> : null}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function QaList({ title, items }: { title: string; items: { question: string; why?: string; outline: string }[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">{title}</p>
      <ol className="space-y-3">
        {items.map((q, i) => (
          <li key={i} className="rounded-lg border border-line p-3 text-sm">
            <p className="font-medium">{q.question}</p>
            {q.why ? <p className="text-xs text-ink-faint">Why they ask: {q.why}</p> : null}
            <p className="mt-1 text-ink-soft">{q.outline}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Analysis({ data, profileSkills }: { data: Record<string, unknown>; profileSkills: string[] }) {
  const list = (k: string) => (Array.isArray(data[k]) ? (data[k] as string[]) : []);
  const unclear = (Array.isArray(data.unclear_wording) ? data.unclear_wording : []) as { quote: string; suggestion: string }[];
  const comparison = data.comparison as { matched: string[]; missing: string[]; suggestions: string[] } | null;
  const owned = new Set(profileSkills.map((s) => s.toLowerCase()));
  const newSkills = list("skills_found").filter((s) => !owned.has(s.toLowerCase()));
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const { msg, pending, run } = useRun();

  return (
    <div className="space-y-4 text-sm">
      <p>{String(data.overview ?? "")}</p>
      {list("missing_sections").length ? (
        <div>
          <p className="font-medium">Missing or thin</p>
          <ul className="list-disc pl-5 text-ink-soft">{list("missing_sections").map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      ) : null}
      {unclear.length ? (
        <div>
          <p className="font-medium">Wording to improve</p>
          <ul className="space-y-2">
            {unclear.map((u) => (
              <li key={u.quote} className="rounded-lg bg-muted p-2">
                <p className="italic">&ldquo;{u.quote}&rdquo;</p>
                <p className="text-ink-soft">→ {u.suggestion}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {comparison ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="font-medium text-success-600">Matches the role</p>
            <ul className="list-disc pl-5 text-ink-soft">{comparison.matched.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
          <div>
            <p className="font-medium text-danger-600">Not shown in your CV</p>
            <ul className="list-disc pl-5 text-ink-soft">{comparison.missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
          {comparison.suggestions.length ? (
            <div className="sm:col-span-2">
              <p className="font-medium">For this application</p>
              <ul className="list-disc pl-5 text-ink-soft">{comparison.suggestions.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {newSkills.length ? (
        <div className="rounded-lg border border-line p-3">
          <p className="font-medium">Skills in your CV that aren&apos;t on your profile</p>
          <p className="text-xs text-ink-faint">Only add the ones you really have.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {newSkills.map((s) => (
              <label key={s} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs">
                <input
                  type="checkbox"
                  className="size-3.5 accent-brand-600"
                  checked={chosen.has(s)}
                  onChange={() => setChosen((c) => (c.has(s) ? new Set([...c].filter((x) => x !== s)) : new Set([...c, s])))}
                />
                {s}
              </label>
            ))}
          </div>
          <Button size="sm" variant="secondary" className="mt-3" disabled={!chosen.size} loading={pending} onClick={() => run(() => addSkillsToProfile([...chosen]))}>
            Add {chosen.size || ""} to my profile
          </Button>
          {msg ? <p className={msg.ok ? "mt-2 text-success-600" : "mt-2 text-danger-600"}>{msg.text}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The job's skills: which this CV shows, and which are missing (tick the ones you have). */
function SkillCoverage({ coverage }: { coverage: { covered: string[]; missing: string[] } }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const { msg, pending, run } = useRun();
  const total = coverage.covered.length + coverage.missing.length;
  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-sm">
      <p className="font-medium">
        This CV shows {coverage.covered.length} of the {total} skills the job asks for
      </p>
      {coverage.covered.length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Skills the CV shows">
          {coverage.covered.map((k) => (
            <li key={k} className="inline-flex items-center gap-1 rounded-full bg-success-50 px-2.5 py-1 text-xs font-medium text-success-900">
              <Check className="size-3" aria-hidden /> {k}
            </li>
          ))}
        </ul>
      ) : null}
      {coverage.missing.length && !added ? (
        <div className="mt-3">
          <p className="text-ink-soft">Missing, because they aren&apos;t on your profile. Tick the ones you really have:</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {coverage.missing.map((k) => {
              const on = picked.includes(k);
              return (
                <li key={k}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked((p) => (on ? p.filter((x) => x !== k) : [...p, k]))}
                    className={cn("rounded-full border px-2.5 py-1 text-xs font-medium", on ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:border-brand-500")}
                  >
                    {k}
                  </button>
                </li>
              );
            })}
          </ul>
          <Button
            className="mt-2"
            size="sm"
            variant="secondary"
            loading={pending}
            disabled={!picked.length}
            onClick={() =>
              run(async () => {
                const r = await addSkillsToProfile(picked);
                if (r.ok) setAdded(true);
                return r;
              })
            }
          >
            {picked.length ? `I have ${picked.length === 1 ? "this" : "these"}: add to my profile` : "Tick the skills you have"}
          </Button>
        </div>
      ) : null}
      {added ? <p className="mt-2 text-success-900">Added. Press Tailor my CV again and the new CV will include them.</p> : null}
      {msg && !msg.ok ? <p className="mt-2 text-danger-600">{msg.text}</p> : null}
    </div>
  );
}

export function DraftReview({ gen, profileSkills = [] }: { gen: Generation; profileSkills?: string[] }) {
  const s = gen.output_structured ?? {};
  const [text, setText] = useState(gen.output ?? "");
  const [cv, setCv] = useState<TailoredCv | null>((s.cv as TailoredCv) ?? null);
  const [copied, setCopied] = useState(false);
  const { msg, pending, run } = useRun();
  const draft = gen.status === "draft";
  const advice = Array.isArray(s.advice) ? (s.advice as string[]) : [];
  const coverage = (s.coverage as { covered: string[]; missing: string[] } | undefined) ?? null;

  return (
    <article className="space-y-4 rounded-xl border border-brand-200 bg-brand-50/30 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-brand-600" aria-hidden /> {KIND_LABELS[gen.kind]}
          <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-700">AI-generated</span>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", draft ? "bg-warning-50 text-warning-900" : gen.status === "approved" ? "bg-success-50 text-success-900" : "bg-muted text-ink-faint")}>
            {draft ? "Needs your review" : gen.status === "approved" ? "Approved" : "Discarded"}
          </span>
        </p>
        <span className="text-xs text-ink-faint">
          <LocalTime iso={gen.created_at} /> · {gen.model}
        </span>
      </header>

      {gen.warnings.length ? (
        <div className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-900" role="note">
          <p className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="size-4" aria-hidden /> Check before using
          </p>
          <ul className="mt-1 list-disc pl-5">{gen.warnings.map((w, i) => <li key={i}>{w.detail}</li>)}</ul>
        </div>
      ) : null}

      {gen.kind === "cv_tailoring" && coverage && coverage.covered.length + coverage.missing.length ? <SkillCoverage coverage={coverage} /> : null}
      {gen.kind === "cv_tailoring" && cv ? <CvEditor cv={cv} readOnly={!draft} onChange={setCv} /> : null}
      {gen.kind === "cover_letter" || gen.kind === "proposal" ? (
        <textarea aria-label={KIND_LABELS[gen.kind]} readOnly={!draft} value={text} onChange={(e) => setText(e.target.value)} rows={14} className={textareaClass} />
      ) : null}
      {gen.kind === "interview_prep" ? (
        <div className="space-y-4">
          <QaList title="Technical" items={s.technical as never} />
          <QaList title="Behavioural" items={s.behavioural as never} />
          <QaList title="About the role" items={s.role_specific as never} />
          {Array.isArray(s.questions_to_ask) && s.questions_to_ask.length ? (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Questions to ask them</p>
              <ul className="list-disc pl-5 text-sm">{(s.questions_to_ask as string[]).map((q) => <li key={q}>{q}</li>)}</ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {gen.kind === "cv_analysis" ? <Analysis data={s} profileSkills={profileSkills} /> : null}

      {advice.length ? (
        <div className="text-sm">
          <p className="font-medium">Suggestions</p>
          <ul className="list-disc pl-5 text-ink-soft">{advice.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      ) : null}

      {msg ? <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert> : null}
      <footer className="flex flex-wrap gap-2">
        {draft && gen.kind !== "cv_analysis" ? (
          <Button
            size="sm"
            loading={pending}
            onClick={() =>
              run(() =>
                approveGeneration(gen.id, gen.kind === "cv_tailoring" && cv ? { cv: { headline: cv.headline, summary: cv.summary, experience: cv.experience.map((e) => ({ id: e.id, bullets: e.bullets.map((b) => b.text) })) } } : { text }),
              )
            }
          >
            <Check aria-hidden /> {gen.kind === "cover_letter" ? "Approve and save to application" : gen.kind === "proposal" ? "Approve and save to project" : "Approve"}
          </Button>
        ) : null}
        {gen.kind === "cv_tailoring" && gen.status === "approved" ? (
          <Button size="sm" loading={pending} onClick={() => run(() => exportCvToDocuments(gen.id))}>
            <FileDown aria-hidden /> Save as Word document
          </Button>
        ) : null}
        {gen.kind === "cover_letter" || gen.kind === "proposal" ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            <Copy aria-hidden /> {copied ? "Copied" : "Copy"}
          </Button>
        ) : null}
        {draft ? (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => discardGeneration(gen.id))}>
            <Trash2 aria-hidden /> Discard
          </Button>
        ) : null}
      </footer>
    </article>
  );
}
