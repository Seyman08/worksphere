"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { DraftNote } from "@/components/ui/draft-note";
import { useDraft } from "@/lib/hooks/use-draft";
import { ConfiguredFields } from "@/components/forms/configured-fields";
import { toFormValues, type FieldDef, type Option } from "@/components/forms/field-config";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { CATEGORY_LABELS } from "@/lib/discovery-params";
import { submitOpportunitySchema } from "@/lib/validation/discovery";
import { CURRENCIES } from "@/app/(app)/profile/profile-fields";
import { submitOpportunity } from "../actions";

export function SubmitForm({ countries }: { countries: Option[] }) {
  const fields: FieldDef[] = [
    { name: "title", label: "Title", type: "text", wide: true, placeholder: "e.g. Social Media Manager" },
    { name: "organisation_name", label: "Employer or client", type: "text" },
    { name: "category", label: "Type", type: "select", options: Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label })) },
    { name: "url", label: "Link to the listing", type: "url", wide: true, placeholder: "https://", hint: "Where you found it or where to apply." },
    { name: "arrangement", label: "Way of working", type: "select", options: [{ value: "remote", label: "Remote" }, { value: "hybrid", label: "Hybrid" }, { value: "on_site", label: "On-site" }] },
    { name: "country", label: "Country", type: "select", options: countries },
    { name: "location_text", label: "Location", type: "text", placeholder: "City, or 'Remote (UK only)'" },
    { name: "deadline", label: "Application deadline", type: "date" },
    { name: "pay_min", label: "Pay from", type: "number" },
    { name: "pay_max", label: "Pay up to", type: "number" },
    { name: "currency", label: "Currency", type: "select", options: CURRENCIES },
    { name: "pay_period", label: "Per", type: "select", options: ["hour", "day", "week", "month", "year", "project"].map((p) => ({ value: p, label: p[0]!.toUpperCase() + p.slice(1) })) },
    { name: "description", label: "Description", type: "textarea", rows: 8, hint: "Paste the listing text so you can refer back to it." },
  ];
  const form = useForm<Record<string, unknown>>({
    resolver: zodResolver(submitOpportunitySchema as never),
    defaultValues: { ...toFormValues(fields, null), category: "employment" },
  });
  const { status, pending, run } = useActionForm(form);
  const values = form.watch();
  const draft = useDraft<Record<string, unknown>>({
    key: "add-job",
    title: `Adding a job${values.title ? `: ${String(values.title)}` : ""}`,
    value: values,
    isEmpty: (d) => !Object.entries(d).some(([k, v]) => k !== "category" && typeof v === "string" && v.trim()),
    restore: (d) => form.reset({ ...form.getValues(), ...d }),
  });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit(() =>
        run(() => {
          draft.discard();
          return submitOpportunity(form.getValues());
        }),
      )}
    >
      {status?.tone === "error" ? <Alert tone="error">{status.text}</Alert> : null}
      <DraftNote restoredAt={draft.restoredAt} savedAt={draft.savedAt} />
      <ConfiguredFields fields={fields} register={form.register} errors={form.formState.errors} idPrefix="submit" />
      <Button type="submit" loading={pending}>
        Add opportunity
      </Button>
    </form>
  );
}
