"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ConfiguredFields } from "@/components/forms/configured-fields";
import { toFormValues, withIsoDateTimes } from "@/components/forms/field-config";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { DraftNote } from "@/components/ui/draft-note";
import { Alert } from "@/components/ui/form-controls";
import { useDraft } from "@/lib/hooks/use-draft";
import type { PipelineKind } from "@/lib/pipeline";
import { recordSchemas } from "@/lib/validation/pipeline";
import { createRecord, updateRecord } from "@/server/pipeline-actions";
import { recordFields } from "./record-fields";

export function RecordForm({ kind, record, onDone }: { kind: PipelineKind; record?: Record<string, unknown> & { id: string }; onDone?: () => void }) {
  const fields = recordFields(kind);
  const form = useForm<Record<string, unknown>>({
    resolver: zodResolver(recordSchemas[kind] as never),
    defaultValues: { ...toFormValues(fields, record), status: (record?.status as string) ?? (kind === "employment" ? "preparing" : "evaluating") },
  });
  const { status, pending, run } = useActionForm(form);

  // A new application or project is saved as you type, so you can finish it later.
  const values = form.watch();
  const defaults = form.formState.defaultValues;
  const draft = useDraft<Record<string, unknown>>({
    key: `record:new:${kind}`,
    title: `New ${kind === "employment" ? "application" : "freelance project"}${values.title ? `: ${String(values.title)}` : ""}`,
    value: record ? {} : values,
    isEmpty: (d) => Boolean(record) || !Object.entries(d).some(([k, v]) => k !== "status" && typeof v === "string" && v.trim() && v !== (defaults?.[k] ?? "")),
    restore: (d) => !record && form.reset({ ...form.getValues(), ...d }),
  });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit(() =>
        run(
          () => {
            const values = withIsoDateTimes(fields, form.getValues());
            if (!record) draft.discard();
            return record ? updateRecord(record.id, values) : createRecord(kind, values);
          },
          () => {
            form.reset(form.getValues());
            onDone?.();
          },
        ),
      )}
    >
      {status ? <Alert tone={status.tone}>{status.text}</Alert> : null}
      {!record ? <DraftNote restoredAt={draft.restoredAt} savedAt={draft.savedAt} /> : null}
      <ConfiguredFields fields={fields} register={form.register} errors={form.formState.errors} idPrefix={record ? `edit-${record.id}` : "new"} />
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>
          {record ? "Save changes" : "Create"}
        </Button>
        {onDone ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
