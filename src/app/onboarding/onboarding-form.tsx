"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { COUNTRIES } from "@/lib/countries";
import { cn } from "@/lib/utils";
import {
  ARRANGEMENTS,
  WORK_MODES,
  WORK_MODE_LABELS,
  onboardingSchema,
  type OnboardingFormValues,
  type OnboardingInput,
} from "@/lib/validation/onboarding";
import { completeOnboarding } from "./actions";

const ARRANGEMENT_LABELS = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site" } as const;

export function OnboardingForm({ defaults }: { defaults: Partial<OnboardingFormValues> }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<OnboardingFormValues, unknown, OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { arrangements: [], preferredTitles: "", ...defaults },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(() => {
    setServerError(null);
    startTransition(async () => {
      // Send the raw form values; the server validates and transforms them again.
      const r = await completeOnboarding(form.getValues());
      if (r && !r.ok) setServerError(r.error);
    });
  });

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-6" noValidate>
      {serverError ? <Alert tone="error">{serverError}</Alert> : null}

      <Field id="fullName" label="Your name" error={errors.fullName?.message}>
        <Input id="fullName" autoComplete="name" {...form.register("fullName")} />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What are you mainly looking for?</legend>
        <Controller
          control={form.control}
          name="primaryMode"
          render={({ field }) => (
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
              {WORK_MODES.map((mode) => (
                <label
                  key={mode}
                  className={cn(
                    "cursor-pointer rounded-lg border p-3 transition-colors",
                    field.value === mode ? "border-brand-500 bg-brand-50" : "border-line hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name={field.name}
                    value={mode}
                    checked={field.value === mode}
                    onChange={() => field.onChange(mode)}
                    className="sr-only"
                  />
                  <span className="block text-sm font-medium">{WORK_MODE_LABELS[mode].title}</span>
                  <span className="block text-xs text-ink-soft">{WORK_MODE_LABELS[mode].description}</span>
                </label>
              ))}
            </div>
          )}
        />
        {errors.primaryMode ? <p className="text-sm text-danger-600">{errors.primaryMode.message}</p> : null}
      </fieldset>

      <Field id="headline" label="Professional headline (optional)" hint="For example: Frontend developer, React and TypeScript">
        <Input id="headline" {...form.register("headline")} />
      </Field>

      <Field id="preferredTitles" label="Roles you're interested in (optional)" hint="Separate with commas, up to 10.">
        <Input id="preferredTitles" placeholder="Product designer, UX researcher" {...form.register("preferredTitles")} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="country" label="Country (optional)" error={errors.country?.message}>
          <select
            id="country"
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
            {...form.register("country")}
          >
            <option value="">Select a country</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="city" label="City (optional)">
          <Input id="city" autoComplete="address-level2" {...form.register("city")} />
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Preferred ways of working (optional)</legend>
        <div className="flex flex-wrap gap-2">
          {ARRANGEMENTS.map((a) => (
            <label key={a} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
              <input type="checkbox" value={a} className="size-4 accent-brand-600" {...form.register("arrangements")} />
              {ARRANGEMENT_LABELS[a]}
            </label>
          ))}
        </div>
      </fieldset>

      <Button type="submit" className="w-full sm:w-auto" loading={pending}>
        Continue to my workspace
      </Button>
    </form>
  );
}
