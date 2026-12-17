/** Pure helpers for the browser extension connection (testable, no server deps). */
import { z } from "zod";
import { SUBMIT_CATEGORIES } from "@/lib/validation/discovery";

export const TOKEN_PREFIX = "wsx_";

/** Only browser-extension pages may call the extension API from a browser. */
export function allowedExtensionOrigin(origin: string | null): string | null {
  if (!origin) return null;
  return /^(chrome-extension|moz-extension|safari-web-extension):\/\/[a-z0-9-]{8,64}$/i.test(origin) ? origin : null;
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = allowedExtensionOrigin(origin);
  return {
    ...(allowed ? { "Access-Control-Allow-Origin": allowed, Vary: "Origin" } : {}),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store",
  };
}

export function bearerToken(header: string | null): string | null {
  const m = header?.match(/^Bearer\s+(wsx_[A-Za-z0-9_-]{30,80})$/);
  return m?.[1] ?? null;
}

const optional = (max: number) => z.string().trim().max(max).optional().default("");

/** What the extension sends when you save a page. Values are re-checked by the normal save rules. */
export const extensionSaveSchema = z.object({
  url: z.url().max(2000).refine((u) => /^https?:\/\//i.test(u), "Only web pages can be saved"),
  title: z.string().trim().min(1, "Add a job title").max(300),
  organisation_name: optional(200),
  location_text: optional(200),
  description: optional(20000),
  category: z.enum(SUBMIT_CATEGORIES).default("employment"),
  arrangement: z.enum(["", "remote", "hybrid", "on_site", "unspecified"]).optional().default(""),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional().default(""),
  track: z.boolean().optional().default(false),
});
export type ExtensionSave = z.output<typeof extensionSaveSchema>;

/** Maps an extension save onto the website's "add one you found" form values. */
export function toSubmitInput(v: ExtensionSave) {
  return {
    title: v.title,
    organisation_name: v.organisation_name,
    category: v.category,
    url: v.url,
    arrangement: v.arrangement,
    country: "",
    location_text: v.location_text,
    description: v.description,
    deadline: v.deadline,
    pay_min: "",
    pay_max: "",
    currency: "",
    pay_period: "",
  };
}

/** Splits "Ada Lovelace-Byron" into first/last for forms that ask separately. */
export function splitName(full: string | null): { first: string; last: string } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] ?? "", last: "" };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1]! };
}
