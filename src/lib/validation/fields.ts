import { z } from "zod";

/**
 * Field builders for forms whose inputs are strings. Each accepts what an
 * HTML input produces and outputs the value the database column expects,
 * turning blanks into null rather than inventing a value.
 */

export const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => v || null);

export const reqText = (max: number, message = "This field is required") =>
  z.string().trim().min(1, message).max(max, `Use ${max} characters or fewer`);

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const optDate = z
  .string()
  .trim()
  .refine((v) => v === "" || (DATE.test(v) && !Number.isNaN(Date.parse(v))), "Enter a valid date")
  .transform((v) => v || null);

export const reqDate = (message = "Enter a date") =>
  z
    .string()
    .trim()
    .refine((v) => DATE.test(v) && !Number.isNaN(Date.parse(v)), message);

export const optNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max), `Enter a number from ${min} to ${max}`)
    .transform((v) => (v === "" ? null : Number(v)));

export const optUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), "Enter a full link starting with https://")
  .transform((v) => v || null);

/** "a, b , ,c" -> ["a", "b", "c"], de-duplicated case-insensitively. */
export function splitList(value: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value.split(/[,\n]/)) {
    const item = raw.trim().replace(/\s+/g, " ");
    const key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

export const list = (maxItems: number, maxLength = 100) =>
  z
    .string()
    .max(maxItems * (maxLength + 2))
    .transform(splitList)
    .pipe(
      z
        .array(z.string().max(maxLength, `Keep each item under ${maxLength} characters`))
        .max(maxItems, `Add up to ${maxItems} items`),
    );

export const optEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.union([z.literal(""), z.enum(values)]).transform((v) => (v === "" ? null : v));

/** Yes / No / not stated. Unanswered stays null; it never becomes "no". */
export const triBool = z.enum(["", "yes", "no"]).transform((v) => (v === "" ? null : v === "yes"));

export const currencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .refine((v) => v === "" || /^[A-Z]{3}$/.test(v), "Choose a currency")
  .transform((v) => v || null);
