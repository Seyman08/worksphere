"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { SkillPicker } from "@/components/forms/skill-picker";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { SKILL_CATALOGUE } from "@/lib/skills-catalogue";
import { SKILL_CATEGORIES, skillSchema } from "@/lib/validation/profile";
import { addSkill, removeSkill, updateSkill } from "./actions";

export type SkillRow = {
  id: string;
  name: string;
  category: string;
  proficiency: number | null;
  years_experience: number | null;
};

const CATEGORY_LABELS: Record<string, string> = {
  technical: "Technical",
  tool: "Tools",
  soft: "Soft skills",
  industry: "Industry knowledge",
  language: "Languages",
};
const PROFICIENCY = ["", "Beginner", "Working knowledge", "Proficient", "Advanced", "Expert"];
const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm";

function SkillChip({ skill }: { skill: SkillRow }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (fn: () => ReturnType<typeof removeSkill>) =>
    startTransition(async () => {
      const r = await fn();
      setError(r.ok ? null : r.error);
    });

  return (
    <li className="flex items-center gap-2 rounded-lg border border-line bg-surface py-1 pl-3 pr-1 text-sm" aria-busy={pending}>
      <span className="font-medium">{skill.name}</span>
      <select
        aria-label={`${skill.name} level`}
        className="rounded border-0 bg-transparent py-0.5 text-xs text-ink-soft"
        value={skill.proficiency ?? ""}
        disabled={pending}
        onChange={(e) =>
          act(() => updateSkill(skill.id, { proficiency: e.target.value, years_experience: skill.years_experience?.toString() ?? "" }))
        }
      >
        <option value="">Level</option>
        {PROFICIENCY.slice(1).map((p, i) => (
          <option key={p} value={i + 1}>
            {p}
          </option>
        ))}
      </select>
      {skill.years_experience !== null ? <span className="text-xs text-ink-faint">{skill.years_experience} yrs</span> : null}
      <button
        type="button"
        className="flex size-6 items-center justify-center rounded text-ink-faint hover:bg-muted hover:text-danger-600"
        aria-label={`Remove ${skill.name}`}
        disabled={pending}
        onClick={() => act(() => removeSkill(skill.id))}
      >
        <X className="size-3.5" />
      </button>
      {error ? <span className="text-xs text-danger-600">{error}</span> : null}
    </li>
  );
}

export function SkillsSection({ skills }: { skills: SkillRow[] }) {
  const form = useForm<{ name: string; category: string; proficiency: string; years_experience: string }>({
    resolver: zodResolver(skillSchema as never),
    defaultValues: { name: "", category: "technical", proficiency: "", years_experience: "" },
  });
  const { status, pending, run } = useActionForm(form);
  const errors = form.formState.errors;
  const owned = useMemo(() => new Set(skills.map((s) => s.name.toLowerCase())), [skills]);

  const grouped = SKILL_CATEGORIES.map((c) => ({ category: c, items: skills.filter((s) => s.category === c) })).filter((g) => g.items.length);

  return (
    <Card id="skills" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Skills</CardTitle>
        <CardDescription>Used to match you to opportunities and to build tailored CVs. Add at least five.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {grouped.length === 0 ? <p className="text-sm text-ink-soft">No skills added yet.</p> : null}
        {grouped.map((g) => (
          <div key={g.category}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">{CATEGORY_LABELS[g.category]}</h3>
            <ul className="flex flex-wrap gap-2">
              {g.items.map((s) => (
                <SkillChip key={s.id} skill={s} />
              ))}
            </ul>
          </div>
        ))}

        <form
          noValidate
          className="space-y-3 border-t border-line pt-5"
          onSubmit={form.handleSubmit(() =>
            run(() => addSkill(form.getValues()), () => form.reset({ ...form.getValues(), name: "", years_experience: "" })),
          )}
        >
          {status ? <Alert tone={status.tone}>{status.text}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
            <Field id="skill-name" label="Add a skill" error={errors.name?.message}>
              <Controller
                control={form.control}
                name="name"
                render={({ field }) => (
                  <SkillPicker
                    id="skill-name"
                    value={field.value}
                    onChange={field.onChange}
                    onPick={(name, category) => {
                      form.setValue("name", name, { shouldDirty: true, shouldValidate: true });
                      if (category) form.setValue("category", category, { shouldDirty: true });
                      document.getElementById("skill-proficiency")?.focus();
                    }}
                    skills={SKILL_CATALOGUE}
                    exclude={owned}
                    invalid={Boolean(errors.name)}
                    describedBy={errors.name ? "skill-name-error" : undefined}
                  />
                )}
              />
            </Field>
            <Field id="skill-category" label="Type">
              <select id="skill-category" className={selectClass} {...form.register("category")}>
                {SKILL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="skill-proficiency" label="Level">
              <select id="skill-proficiency" className={selectClass} {...form.register("proficiency")}>
                <option value="">Not set</option>
                {PROFICIENCY.slice(1).map((p, i) => (
                  <option key={p} value={i + 1}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="skill-years" label="Years" error={errors.years_experience?.message}>
              <Input id="skill-years" type="number" min={0} step="0.5" inputMode="decimal" {...form.register("years_experience")} />
            </Field>
            <Button type="submit" loading={pending}>
              Add
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
