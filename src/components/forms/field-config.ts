/**
 * Declarative form fields. Field names match database columns and the Zod
 * schemas in lib/validation/profile.ts.
 */
export type Option = { value: string; label: string };

export type FieldDef = {
  name: string;
  label: string;
  type: "text" | "textarea" | "date" | "datetime" | "email" | "number" | "url" | "tel" | "select" | "checkbox" | "list" | "lines" | "multicheck" | "tribool";
  options?: Option[];
  hint?: string;
  placeholder?: string;
  wide?: boolean;
  rows?: number;
  step?: string;
};

type Row = Record<string, unknown> | null | undefined;

/** Turns a database row into the string/boolean values the inputs expect. */
export function toFormValues(fields: FieldDef[], row: Row): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = row?.[f.name];
    switch (f.type) {
      case "checkbox":
        out[f.name] = v === true;
        break;
      case "multicheck":
        out[f.name] = Array.isArray(v) ? v : [];
        break;
      case "list":
        out[f.name] = Array.isArray(v) ? v.join(", ") : "";
        break;
      case "lines":
        out[f.name] = Array.isArray(v) ? v.join("\n") : "";
        break;
      case "datetime": {
        // ISO -> value for <input type="datetime-local"> in the browser's time zone.
        if (typeof v === "string" && v) {
          const d = new Date(v);
          const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
          out[f.name] = Number.isNaN(d.getTime()) ? "" : local.toISOString().slice(0, 16);
        } else out[f.name] = "";
        break;
      }
      case "tribool":
        out[f.name] = v === true ? "yes" : v === false ? "no" : "";
        break;
      default:
        out[f.name] = v === null || v === undefined ? "" : String(v);
    }
  }
  return out;
}

export const label = (value: string) => value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export const opts = (values: readonly string[], labels: Record<string, string> = {}): Option[] =>
  values.map((v) => ({ value: v, label: labels[v] ?? label(v) }));

/** Converts datetime-local values (browser time) to ISO strings before sending. */
export function withIsoDateTimes(fields: FieldDef[], values: Record<string, unknown>): Record<string, unknown> {
  const out = { ...values };
  for (const f of fields) {
    if (f.type !== "datetime") continue;
    const v = out[f.name];
    out[f.name] = typeof v === "string" && v ? new Date(v).toISOString() : "";
  }
  return out;
}

/** Same, for a single datetime-local value. */
export function localToIso(value: string): string {
  return value ? new Date(value).toISOString() : "";
}
