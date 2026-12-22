"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DraftNote } from "@/components/ui/draft-note";
import { useDraft } from "@/lib/hooks/use-draft";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { POST_CATEGORIES, FREELANCE_LIKE, type PostFormValues } from "@/lib/hiring";

export type { PostFormValues };
import { savePost } from "@/server/hiring/actions";
import { Msg, useRun } from "./use-run";

type Option = { value: string; label: string };
const select = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm aria-[invalid=true]:border-danger-500";
const area = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm aria-[invalid=true]:border-danger-500";

export function PostForm({ postId, initial, countries, currencies }: { postId: string | null; initial: PostFormValues; countries: Option[]; currencies: Option[] }) {
  const router = useRouter();
  const [v, setV] = useState<PostFormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const { msg, setMsg, pending, run } = useRun();
  const set = <K extends keyof PostFormValues>(k: K, value: PostFormValues[K]) => setV((p) => ({ ...p, [k]: value }));
  const err = (k: string) => errors[k]?.[0];
  const freelance = FREELANCE_LIKE.includes(v.category);

  // Saved as you type, so a half-written post is waiting when you come back.
  const draft = useDraft<PostFormValues>({
    key: `post:${postId ?? "new"}`,
    title: postId ? `Editing your job post: ${v.title || "untitled"}` : `New job post${v.title ? `: ${v.title}` : ""}`,
    value: v,
    isEmpty: (d) => JSON.stringify(d) === JSON.stringify(initial),
    restore: (d) => setV({ ...initial, ...d }),
  });

  const save = () =>
    run(
      async () => {
        const r = await savePost(postId, v);
        setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
        if (r.ok) draft.discard();
        return r;
      },
      (r) => {
        if (!postId && r.ok && r.data) router.push(`/hiring/${r.data.id}`);
      },
    );

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        save();
      }}
    >
      <DraftNote restoredAt={draft.restoredAt} savedAt={draft.savedAt} onStartOver={() => { draft.discard(); setV(initial); }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="p-title" label="Title" error={err("title")}>
            <Input id="p-title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={200} placeholder="e.g. Social Media Strategist" aria-invalid={Boolean(err("title"))} />
          </Field>
        </div>
        <Field id="p-category" label="Type" error={err("category")}>
          <select id="p-category" className={select} value={v.category} onChange={(e) => { set("category", e.target.value); set("accepts_proposals", FREELANCE_LIKE.includes(e.target.value)); set("pay_period", FREELANCE_LIKE.includes(e.target.value) ? "project" : "year"); }}>
            {Object.entries(POST_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field id="p-company" label="Company or your name" error={err("company_name")}>
          <Input id="p-company" value={v.company_name} onChange={(e) => set("company_name", e.target.value)} maxLength={200} aria-invalid={Boolean(err("company_name"))} />
        </Field>
        <Field id="p-website" label="Website (optional)" error={err("company_website")} hint="Helps applicants trust the post.">
          <Input id="p-website" type="url" value={v.company_website} onChange={(e) => set("company_website", e.target.value)} placeholder="https://" aria-invalid={Boolean(err("company_website"))} />
        </Field>
        <Field id="p-arrangement" label="Way of working">
          <select id="p-arrangement" className={select} value={v.arrangement} onChange={(e) => set("arrangement", e.target.value)}>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="on_site">On-site</option>
            <option value="unspecified">Not specified</option>
          </select>
        </Field>
        <Field id="p-country" label="Country" error={err("country")}>
          <select id="p-country" className={select} value={v.country} onChange={(e) => set("country", e.target.value)}>
            <option value="">Anywhere</option>
            {countries.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <Field id="p-location" label="Location (optional)">
          <Input id="p-location" value={v.location_text} onChange={(e) => set("location_text", e.target.value)} maxLength={200} placeholder="e.g. Manchester, or Remote (UK only)" />
        </Field>
        <div className="sm:col-span-2">
          <Field id="p-description" label="Description" error={err("description")} hint="What they'll do, what you're looking for, and anything about pay or hours.">
            <textarea id="p-description" rows={10} className={area} value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={20000} aria-invalid={Boolean(err("description"))} />
          </Field>
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">{freelance ? "Budget" : "Pay"} (optional, but posts with pay get more applicants)</legend>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field id="p-min" label="From" error={err("pay_min")}>
            <Input id="p-min" inputMode="decimal" value={v.pay_min} onChange={(e) => set("pay_min", e.target.value)} aria-invalid={Boolean(err("pay_min"))} />
          </Field>
          <Field id="p-max" label="Up to" error={err("pay_max")}>
            <Input id="p-max" inputMode="decimal" value={v.pay_max} onChange={(e) => set("pay_max", e.target.value)} aria-invalid={Boolean(err("pay_max"))} />
          </Field>
          <Field id="p-currency" label="Currency" error={err("pay_currency")}>
            <select id="p-currency" className={select} value={v.pay_currency} onChange={(e) => set("pay_currency", e.target.value)}>
              <option value="">Choose</option>
              {currencies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Field>
          <Field id="p-period" label="Per" error={err("pay_period")}>
            <select id="p-period" className={select} value={v.pay_period} onChange={(e) => set("pay_period", e.target.value)}>
              <option value="">Choose</option>
              {["hour", "day", "week", "month", "year", "project"].map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}
            </select>
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">What applicants send</legend>
        <p className="text-sm text-ink-soft">Everyone sends their Worksphere profile and can attach a CV.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="p-cover" label="Cover letter">
            <select id="p-cover" className={select} value={v.cover_letter} onChange={(e) => set("cover_letter", e.target.value as PostFormValues["cover_letter"])}>
              <option value="off">Don&apos;t ask</option>
              <option value="optional">Optional</option>
              <option value="required">Required</option>
            </select>
          </Field>
          <Field id="p-deadline" label="Closing date (optional)" error={err("deadline")}>
            <Input id="p-deadline" type="date" value={v.deadline} onChange={(e) => set("deadline", e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-brand-600" checked={v.accepts_proposals} onChange={(e) => set("accepts_proposals", e.target.checked)} />
          Ask for a price quote and delivery time (for freelance projects)
        </label>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Screening questions (optional, up to 10)</legend>
        {err("questions") ? <p className="text-sm text-danger-600">{err("questions")}</p> : null}
        {v.questions.map((q, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
            <Input aria-label={`Question ${i + 1}`} value={q.prompt} maxLength={300} placeholder="e.g. Do you have the right to work in the UK?"
              onChange={(e) => set("questions", v.questions.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)))} />
            <select aria-label="Answer type" className={`${select} sm:w-36`} value={q.kind} onChange={(e) => set("questions", v.questions.map((x, j) => (j === i ? { ...x, kind: e.target.value as "text" | "yes_no" } : x)))}>
              <option value="text">Written answer</option>
              <option value="yes_no">Yes or no</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" className="size-4 accent-brand-600" checked={q.required} onChange={(e) => set("questions", v.questions.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)))} /> Required
            </label>
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => set("questions", v.questions.filter((_, j) => j !== i))}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        {v.questions.length < 10 ? (
          <Button type="button" variant="secondary" size="sm" onClick={() => set("questions", [...v.questions, { prompt: "", kind: "text", required: true }])}>
            <Plus aria-hidden /> Add a question
          </Button>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}>{postId ? "Save changes" : "Save draft"}</Button>
        <Msg msg={msg} />
      </div>
    </form>
  );
}
