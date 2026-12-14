"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ConfiguredFields } from "@/components/forms/configured-fields";
import type { FieldDef } from "@/components/forms/field-config";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { personalSchema, professionalSchema } from "@/lib/validation/profile";
import { saveProfessional, savePersonal } from "./actions";

const SECTIONS = {
  personal: { schema: personalSchema, action: savePersonal },
  professional: { schema: professionalSchema, action: saveProfessional },
} as const;

/** One-record section (personal or professional details) with its own save button. */
export function SectionForm({
  section,
  fields,
  defaults,
}: {
  section: keyof typeof SECTIONS;
  fields: FieldDef[];
  defaults: Record<string, unknown>;
}) {
  const { schema, action } = SECTIONS[section];
  const form = useForm<Record<string, unknown>>({
    // Input values are strings/booleans; the schema converts them for the database.
    resolver: zodResolver(schema as never),
    defaultValues: defaults,
  });
  const { status, pending, run } = useActionForm(form);

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit(() => run(() => action(form.getValues()), () => form.reset(form.getValues())))}
    >
      {status ? <Alert tone={status.tone}>{status.text}</Alert> : null}
      <ConfiguredFields fields={fields} register={form.register} errors={form.formState.errors} idPrefix={section} />
      <div className="flex items-center gap-3">
        <Button type="submit" loading={pending} disabled={!form.formState.isDirty}>
          Save
        </Button>
        {form.formState.isDirty ? <span className="text-sm text-ink-faint">Unsaved changes</span> : null}
      </div>
    </form>
  );
}
