"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Layers, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { variantSchema } from "@/lib/validation/profile";
import { deleteVariant, saveVariant } from "../actions";

export type Choice = { id: string; label: string; detail?: string };
export type Variant = {
  id: string;
  name: string;
  target_role: string | null;
  headline_override: string | null;
  summary_override: string | null;
  included_experience_ids: string[];
  included_skill_ids: string[];
  included_education_ids: string[];
  included_portfolio_ids: string[];
  is_default: boolean;
};
export type Choices = { experience: Choice[]; skills: Choice[]; education: Choice[]; portfolio: Choice[] };
type Base = { headline: string; summary: string };

type FormValues = {
  name: string;
  target_role: string;
  headline_override: string;
  summary_override: string;
  included_experience_ids: string[];
  included_skill_ids: string[];
  included_education_ids: string[];
  included_portfolio_ids: string[];
  is_default: boolean;
};

const GROUPS = [
  ["included_experience_ids", "experience", "Experience"],
  ["included_skill_ids", "skills", "Skills"],
  ["included_education_ids", "education", "Education"],
  ["included_portfolio_ids", "portfolio", "Portfolio projects"],
] as const;

const textareaClass = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm placeholder:text-ink-faint";

function Preview({ values, choices, base }: { values: FormValues; choices: Choices; base: Base }) {
  const pick = (ids: string[], list: Choice[]) => list.filter((c) => ids.includes(c.id));
  const headline = values.headline_override?.trim() || base.headline;
  const summary = values.summary_override?.trim() || base.summary;
  return (
    <div className="space-y-3 rounded-lg border border-line bg-muted/50 p-4 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Preview</p>
      <p className="font-semibold">{headline || <span className="text-ink-faint">No headline</span>}</p>
      <p className="whitespace-pre-line text-ink-soft">{summary || <span className="text-ink-faint">No summary</span>}</p>
      {GROUPS.map(([field, key, title]) => {
        const items = pick(values[field] ?? [], choices[key]);
        return (
          <div key={field}>
            <p className="font-medium">
              {title} <span className="text-ink-faint">({items.length})</span>
            </p>
            {items.length ? (
              <p className="text-ink-soft">{items.map((i) => i.label).join(" · ")}</p>
            ) : (
              <p className="text-ink-faint">None included</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function VariantForm({
  variant,
  choices,
  base,
  onDone,
}: {
  variant: Variant | null;
  choices: Choices;
  base: Base;
  onDone: () => void;
}) {
  const all = (key: keyof Choices) => choices[key].map((c) => c.id);
  const form = useForm<FormValues>({
    resolver: zodResolver(variantSchema as never),
    defaultValues: {
      name: variant?.name ?? "",
      target_role: variant?.target_role ?? "",
      headline_override: variant?.headline_override ?? "",
      summary_override: variant?.summary_override ?? "",
      // A new version starts with everything included; untick what doesn't fit.
      included_experience_ids: variant?.included_experience_ids ?? all("experience"),
      included_skill_ids: variant?.included_skill_ids ?? all("skills"),
      included_education_ids: variant?.included_education_ids ?? all("education"),
      included_portfolio_ids: variant?.included_portfolio_ids ?? all("portfolio"),
      is_default: variant?.is_default ?? false,
    },
  });
  const values = useWatch({ control: form.control }) as FormValues;
  const { status, pending, run } = useActionForm(form);
  const errors = form.formState.errors;

  return (
    <form
      noValidate
      className="grid gap-6 lg:grid-cols-[1fr_320px]"
      onSubmit={form.handleSubmit(() => run(() => saveVariant(variant?.id ?? null, form.getValues()), onDone))}
    >
      <div className="space-y-4">
        {status?.tone === "error" ? <Alert tone="error">{status.text}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="v-name" label="Version name" error={errors.name?.message}>
            <Input id="v-name" placeholder="Freelance design profile" {...form.register("name")} />
          </Field>
          <Field id="v-role" label="Target role">
            <Input id="v-role" placeholder="Product designer" {...form.register("target_role")} />
          </Field>
        </div>
        <Field id="v-headline" label="Headline for this version" hint={base.headline ? `Leave blank to use: "${base.headline}"` : undefined}>
          <Input id="v-headline" {...form.register("headline_override")} />
        </Field>
        <Field id="v-summary" label="Summary for this version" hint="Leave blank to use your main summary.">
          <textarea id="v-summary" rows={4} className={textareaClass} {...form.register("summary_override")} />
        </Field>

        {GROUPS.map(([field, key, title]) => (
          <fieldset key={field} className="space-y-2">
            <legend className="text-sm font-medium">{title} to include</legend>
            {choices[key].length === 0 ? (
              <p className="text-sm text-ink-faint">Nothing added to your profile yet.</p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {choices[key].map((c) => (
                  <label key={c.id} className="flex items-start gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                    <input type="checkbox" value={c.id} className="mt-0.5 size-4 accent-brand-600" {...form.register(field)} />
                    <span>
                      {c.label}
                      {c.detail ? <span className="block text-xs text-ink-faint">{c.detail}</span> : null}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        ))}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-brand-600" {...form.register("is_default")} />
          Use this as my default version
        </label>
        <div className="flex gap-2">
          <Button type="submit" loading={pending}>
            {variant ? "Save changes" : "Create version"}
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </div>
      <div className="lg:sticky lg:top-20 lg:self-start">
        <Preview values={values} choices={choices} base={base} />
      </div>
    </form>
  );
}

function DeleteVariant({ id }: { id: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!confirming)
    return (
      <Button variant="ghost" size="icon" aria-label="Delete version" onClick={() => setConfirming(true)}>
        <Trash2 />
      </Button>
    );
  return (
    <span className="flex items-center gap-2">
      {error ? <span className="text-sm text-danger-600">{error}</span> : null}
      <Button
        variant="danger"
        size="sm"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await deleteVariant(id);
            if (!r.ok) setError(r.error);
          })
        }
      >
        Delete
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Keep
      </Button>
    </span>
  );
}

export function VariantsManager({
  variants,
  choices,
  base,
  limit,
  planCode,
}: {
  variants: Variant[];
  choices: Choices;
  base: Base;
  limit: number;
  planCode: string;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const atLimit = variants.length >= limit;
  const count = (v: Variant) =>
    `${v.included_experience_ids.length} roles · ${v.included_skill_ids.length} skills · ${v.included_education_ids.length} education · ${v.included_portfolio_ids.length} projects`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">
          {variants.length} of {limit} version{limit === 1 ? "" : "s"} used on the <span className="capitalize">{planCode}</span> plan.
        </p>
        {editing !== "new" ? (
          <Button onClick={() => setEditing("new")} disabled={atLimit} title={atLimit ? "You've reached your plan's limit" : undefined}>
            <Plus aria-hidden /> New version
          </Button>
        ) : null}
      </div>

      {editing === "new" ? (
        <Card>
          <CardHeader>
            <CardTitle>New profile version</CardTitle>
          </CardHeader>
          <CardContent>
            <VariantForm variant={null} choices={choices} base={base} onDone={() => setEditing(null)} />
          </CardContent>
        </Card>
      ) : null}

      {variants.length === 0 && editing !== "new" ? (
        <EmptyState
          icon={Layers}
          title="No profile versions yet"
          description="Create a version for each kind of work you go for, such as a software role and a freelance design profile. Each one picks the experience and skills to highlight, without copying your profile."
        />
      ) : null}

      {variants.map((v) => (
        <Card key={v.id}>
          {editing === v.id ? (
            <CardContent>
              <VariantForm variant={v} choices={choices} base={base} onDone={() => setEditing(null)} />
            </CardContent>
          ) : (
            <CardHeader className="flex flex-row items-start justify-between gap-3 pb-5">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  {v.name}
                  {v.is_default ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                      <Star className="size-3" aria-hidden /> Default
                    </span>
                  ) : null}
                </CardTitle>
                <CardDescription>
                  {v.target_role ? `For ${v.target_role} · ` : ""}
                  {count(v)}
                </CardDescription>
              </div>
              <div className="flex items-center">
                <Button variant="ghost" size="icon" aria-label="Edit version" onClick={() => setEditing(v.id)}>
                  <Pencil />
                </Button>
                <DeleteVariant id={v.id} />
              </div>
            </CardHeader>
          )}
        </Card>
      ))}
    </div>
  );
}
