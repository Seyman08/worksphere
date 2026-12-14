"use client";

import type { FieldErrors, UseFormRegister, FieldValues } from "react-hook-form";
import { Field, Input } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import type { FieldDef } from "./field-config";

const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm aria-[invalid=true]:border-danger-500";
const textareaClass =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm placeholder:text-ink-faint focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200 aria-[invalid=true]:border-danger-500";

function errorText(errors: FieldErrors, name: string): string | undefined {
  const e = errors[name];
  return e && typeof e.message === "string" ? e.message : undefined;
}

/** Renders a list of field definitions as a responsive two-column grid. */
export function ConfiguredFields<T extends FieldValues>({
  fields,
  register,
  errors,
  idPrefix,
}: {
  fields: FieldDef[];
  register: UseFormRegister<T>;
  errors: FieldErrors<T>;
  idPrefix: string;
}) {
  // react-hook-form's register is typed per form; field names come from config.
  const reg = register as unknown as UseFormRegister<FieldValues>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const id = `${idPrefix}-${f.name}`;
        const error = errorText(errors as FieldErrors, f.name);
        const common = { id, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined };
        const wide = f.wide || f.type === "textarea" || f.type === "lines" || f.type === "multicheck";

        if (f.type === "checkbox") {
          return (
            <label key={f.name} className={cn("flex items-center gap-2 self-end pb-2 text-sm", wide && "sm:col-span-2")}>
              <input type="checkbox" className="size-4 accent-brand-600" {...reg(f.name)} />
              {f.label}
            </label>
          );
        }

        if (f.type === "multicheck") {
          return (
            <fieldset key={f.name} className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium">{f.label}</legend>
              <div className="flex flex-wrap gap-2">
                {f.options?.map((o) => (
                  <label key={o.value} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
                    <input type="checkbox" value={o.value} className="size-4 accent-brand-600" {...reg(f.name)} />
                    {o.label}
                  </label>
                ))}
              </div>
              {error ? <p className="text-sm text-danger-600">{error}</p> : null}
            </fieldset>
          );
        }

        let control;
        if (f.type === "textarea" || f.type === "lines") {
          control = <textarea {...common} rows={f.rows ?? 4} placeholder={f.placeholder} className={textareaClass} {...reg(f.name)} />;
        } else if (f.type === "select" || f.type === "tribool") {
          const options = f.type === "tribool" ? [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] : f.options ?? [];
          control = (
            <select {...common} className={selectClass} {...reg(f.name)}>
              <option value="">{f.type === "tribool" ? "Prefer not to say" : "Not specified"}</option>
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          );
        } else {
          const inputType = f.type === "list" ? "text" : f.type === "datetime" ? "datetime-local" : f.type;
          control = (
            <Input
              {...common}
              type={inputType}
              step={f.type === "number" ? (f.step ?? "any") : undefined}
              inputMode={f.type === "number" ? "decimal" : undefined}
              placeholder={f.placeholder}
              {...reg(f.name)}
            />
          );
        }

        return (
          <div key={f.name} className={cn(wide && "sm:col-span-2")}>
            <Field id={id} label={f.label} error={error} hint={f.hint ?? (f.type === "list" ? "Separate with commas." : f.type === "lines" ? "One per line." : undefined)}>
              {control}
            </Field>
          </div>
        );
      })}
    </div>
  );
}
