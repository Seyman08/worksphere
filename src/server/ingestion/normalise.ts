import { createHash } from "node:crypto";
import { COUNTRY_ALIASES } from "./countries";
import type { Arrangement, Category, EmploymentType, PayPeriod } from "./types";

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------
export { decodeEntities, htmlToText } from "@/lib/text";
import { decodeEntities } from "@/lib/text";

export function cleanTitle(title: string): string {
  return decodeEntities(title).replace(/\s+/g, " ").trim().slice(0, 300);
}

// ---------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------
/** Finds an ISO country code in free text; returns null if unsure. */
const US_STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR".split(" "));

export function detectCountry(...texts: (string | null | undefined)[]): string | null {
  for (const text of texts) {
    if (!text) continue;
    // "Manchester, PA" or "Cambridge, MA 02139" is the US, not a British city of the same name.
    const state = /,\s*([A-Z]{2})(?:\s+\d{5})?\s*(?:$|[,;(|])/.exec(text);
    if (state?.[1] && US_STATES.has(state[1])) return "US";
    const t = ` ${text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ")} `;
    for (const [alias, code] of COUNTRY_ALIASES) if (t.includes(` ${alias} `)) return code;
  }
  return null;
}

export function detectArrangement(input: { remote?: boolean | null; hybrid?: boolean | null; text?: string | null; hasCity?: boolean }): Arrangement {
  const t = (input.text ?? "").toLowerCase();
  if (input.hybrid || /\bhybrid\b/.test(t)) return "hybrid";
  if (input.remote || /\b(remote|anywhere|work from home|wfh|distributed)\b/.test(t)) return "remote";
  if (/\b(on-?site|in[- ]office|onsite)\b/.test(t)) return "on_site";
  return input.hasCity ? "on_site" : "unspecified";
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------
export function detectEmploymentType(text: string | null | undefined): EmploymentType | null {
  const t = (text ?? "").toLowerCase();
  if (!t) return null;
  if (/intern/.test(t)) return "internship";
  if (/apprentice/.test(t)) return "apprenticeship";
  if (/part[\s_-]?time/.test(t)) return "part_time";
  if (/temp|seasonal|fixed[\s_-]?term/.test(t)) return "temporary";
  if (/full[\s_-]?time|permanent|fulltime/.test(t)) return "full_time";
  if (/contract|freelance/.test(t)) return "other";
  return null;
}

export function detectCategory(title: string, employmentTypeText: string | null | undefined): Category {
  const t = `${title} ${employmentTypeText ?? ""}`.toLowerCase();
  if (/\b(intern|internship|placement year|industrial placement)\b/.test(t)) return "internship";
  if (/\b(graduate (scheme|programme|program|trainee)|grad scheme|trainee programme)\b/.test(t)) return "graduate_programme";
  if (/\bfreelance\b/.test(t)) return "freelance";
  if (/\bconsult(ant|ing)\b/.test(t) && /\b(contract|freelance|independent)\b/.test(t)) return "consulting";
  if (/\b(contract|contractor|fixed[- ]term|day rate|outside ir35|inside ir35|c2c)\b/.test(t)) return "contract";
  if (/\b(temporary|temp|seasonal)\b/.test(t)) return "temporary";
  return "employment";
}

const SENIORITY: [RegExp, string][] = [
  [/\b(intern|internship)\b/, "entry"],
  [/\b(junior|jr\.?|entry[- ]level|graduate|associate)\b/, "junior"],
  [/\b(principal|staff|distinguished)\b/, "principal"],
  [/\b(head of|director|vp|vice president|chief|cto|cfo|ceo|coo|cmo)\b/, "executive"],
  [/\b(lead|manager|team lead)\b/, "lead"],
  [/\b(senior|sr\.?)\b/, "senior"],
  [/\b(mid[- ]level|intermediate)\b/, "mid"],
];

export function detectSeniority(...texts: (string | null | undefined)[]): string | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  for (const [re, level] of SENIORITY) if (re.test(t)) return level;
  return null;
}

/** "5+ years", "at least 3 years of experience" -> 5 / 3. Only clear statements. */
export function detectExperienceYears(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = text.match(/(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?)(?:'|’)?\s*(?:of\s+)?(?:professional\s+|relevant\s+|hands-on\s+|industry\s+)?experience/i);
  const n = m?.[1] ? Number(m[1]) : null;
  return n !== null && n > 0 && n <= 30 ? n : null;
}

export function detectSponsorship(text: string | null | undefined): boolean | null {
  const t = (text ?? "").toLowerCase();
  if (/(unable|not able|cannot|can't|won't|will not|do not|don't|no)\s+(to\s+)?(offer|provide)?\s*(visa\s+)?sponsor/.test(t)) return false;
  if (/(visa\s+sponsorship\s+(is\s+)?(available|offered|provided)|we\s+(can|will)\s+sponsor|sponsorship\s+available)/.test(t)) return true;
  return null;
}

export function periodFromText(text: string | null | undefined): PayPeriod | null {
  const t = (text ?? "").toLowerCase();
  if (/hour/.test(t)) return "hour";
  if (/day|daily/.test(t)) return "day";
  if (/week/.test(t)) return "week";
  if (/month/.test(t)) return "month";
  if (/year|annual|annum|yr/.test(t)) return "year";
  return null;
}

export function positiveOrNull(n: unknown): number | null {
  const v = typeof n === "string" ? Number(n) : n;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

export function isoOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const d = typeof value === "number" ? new Date(value < 1e12 ? value * 1000 : value) : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function httpUrlOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------
const TITLE_NOISE = /\b(remote|hybrid|on-?site|full[- ]time|part[- ]time|m\/f\/d|f\/m\/d|w\/m\/d)\b/g;

function normalisePart(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(TITLE_NOISE, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(inc|ltd|llc|gmbh|plc|limited|corp|co)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Same title + same organisation + same place = the same job, regardless of
 * which source it came from.
 */
export function dedupeKey(title: string, organisation: string | null, arrangement: Arrangement, country: string | null, city: string | null): string {
  const place = arrangement === "remote" ? "remote" : normalisePart(city) || (country ?? "").toLowerCase() || "unknown";
  const basis = `${normalisePart(title)}|${normalisePart(organisation)}|${place}`;
  return createHash("sha256").update(basis).digest("hex");
}

export function contentHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Currencies where a yearly salary is always well into the thousands. */
const STRONG_CURRENCIES = new Set(["USD", "GBP", "EUR", "CAD", "AUD", "CHF", "NZD", "SGD", "SEK", "NOK", "DKK"]);

/**
 * Corrects a pay period a source got wrong. Some sources label every salary
 * "per year", so an hourly rate shows as "US$70–120 a year". Uses the
 * listing's own words first ("per hour", "/hr", "monthly"), then the size of
 * the figure: in strong currencies nobody earns under 1,000 a year for a job.
 */
export function plausiblePeriod(
  salary: { min: number | null; max: number | null; currency: string | null; period: PayPeriod | null } | null,
  text: string | null | undefined,
): PayPeriod | null {
  if (!salary) return null;
  const said = salary.period;
  const t = (text ?? "").toLowerCase();
  const top = salary.max ?? salary.min ?? 0;
  // Pay wording only ("per hour", "/hr", "$70 an hour"), never "8 hours a day" or "within a month".
  const stated =
    /(?:\bper|\/)\s?(?:hour|hr)\b|\d\s?(?:an|\/)\s?(?:hour|hr)\b|\bhourly (?:rate|pay)\b/.test(t) ? "hour"
    : /(?:\bper|\/)\s?day\b|\bdaily rate\b/.test(t) ? "day"
    : /(?:\bper|\/)\s?(?:month|mo)\b|\bmonthly (?:salary|pay|stipend|rate)\b/.test(t) ? "month"
    : null;
  if (said && said !== "year") return said;
  // A stated period only wins if the figure fits it.
  const fits = stated === "hour" ? top <= 1000 : stated === "day" ? top <= 5000 : stated === "month" ? top <= 100000 || !STRONG_CURRENCIES.has((salary.currency ?? "").toUpperCase()) : false;
  if (stated && top && fits) return stated;
  if (top && STRONG_CURRENCIES.has((salary.currency ?? "").toUpperCase())) {
    if (top <= 500) return "hour";
    if (top <= 1500) return "day";
  }
  return said;
}
