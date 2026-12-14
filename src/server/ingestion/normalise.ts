import { createHash } from "node:crypto";
import { COUNTRY_ALIASES } from "./countries";
import type { Arrangement, Category, EmploymentType, PayPeriod } from "./types";

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------
const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", bull: "•", pound: "£", euro: "€", copy: "©",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/**
 * Converts listing HTML to plain text. We store and display text only,
 * so no third-party markup is ever rendered in the app.
 */
export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null;
  let s = html.includes("&lt;") && !html.includes("<") ? decodeEntities(html) : html; // double-encoded feeds
  s = s
    .replace(/<(script|style|iframe|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|ul|ol|section|tr)>/gi, "\n")
    .replace(/<h[1-6][^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s)
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s.length > 0 ? s.slice(0, 20000) : null;
}

export function cleanTitle(title: string): string {
  return decodeEntities(title).replace(/\s+/g, " ").trim().slice(0, 300);
}

// ---------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------
/** Finds an ISO country code in free text; returns null if unsure. */
export function detectCountry(...texts: (string | null | undefined)[]): string | null {
  for (const text of texts) {
    if (!text) continue;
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
