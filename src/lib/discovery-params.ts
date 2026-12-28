import { extractPlace } from "./places";
import { REGIONS, isRegion } from "./regions";
import { z } from "zod";

export const CATEGORY_LABELS: Record<string, string> = {
  employment: "Job",
  freelance: "Freelance",
  contract: "Contract",
  internship: "Internship",
  graduate_programme: "Graduate programme",
  temporary: "Temporary",
  gig: "Gig",
  consulting: "Consulting",
};
export const ARRANGEMENT_LABELS: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site", unspecified: "Not stated" };
export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full-time", part_time: "Part-time", temporary: "Temporary", internship: "Internship", apprenticeship: "Apprenticeship", other: "Other",
};
export const LEVEL_LABELS: Record<string, string> = { entry: "Entry", junior: "Junior", mid: "Mid", senior: "Senior", lead: "Lead", principal: "Principal", executive: "Executive" };
export const SORTS = { match: "Best match", relevance: "Relevance", newest: "Recently published", discovered: "Recently discovered", compensation: "Highest pay", deadline: "Closing soonest" } as const;
export const POSTED_WITHIN = { "1": "Last 24 hours", "3": "Last 3 days", "7": "Last week", "14": "Last 2 weeks" } as const;
/** Jobs older than this are closed everywhere: only fresh jobs are shown. */
export const MAX_JOB_AGE_DAYS = 21;

export const PAGE_SIZE = 20;
/** Match sorting scores this many of the newest results in memory. */
export const MATCH_POOL = 100;

const multi = <T extends string>(values: readonly T[]) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter((x): x is T => (values as readonly string[]).includes(x)));

const posInt = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v && /^\d+$/.test(v) ? Math.min(Number(v), max) : null));

export const discoverParamsSchema = z.object({
  q: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim().slice(0, 200)),
  type: multi(Object.keys(CATEGORY_LABELS)),
  work: multi(["remote", "hybrid", "on_site"] as const),
  etype: multi(Object.keys(EMPLOYMENT_TYPE_LABELS)),
  level: multi(Object.keys(LEVEL_LABELS)),
  country: z
    .string()
    .optional()
    .transform((v) => (v && /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : null)),
  /** One-tap region chip: ng, africa, uk, europe, remote, asia, americas. */
  region: z
    .string()
    .optional()
    .transform((v) => (isRegion(v) ? v : null)),
  source: multi(["remoteok", "jobicy", "remotive", "arbeitnow", "arbeitnow_uk", "reed", "adzuna", "jooble", "greenhouse", "lever", "ashby", "smartrecruiters", "workable", "himalayas", "recruitee", "personio", "breezy", "usajobs", "user_submitted", "worksphere"] as const),
  minSalary: posInt(100_000_000),
  currency: z
    .string()
    .optional()
    .transform((v) => (v && /^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : null)),
  minBudget: posInt(100_000_000),
  posted: z
    .string()
    .optional()
    .transform((v) => (v && v in POSTED_WITHIN ? Number(v) : null)),
  sponsorship: z
    .string()
    .optional()
    .transform((v) => v === "1"),
  deadline: z
    .string()
    .optional()
    .transform((v) => v === "1"),
  sort: z
    .string()
    .optional()
    .transform((v) => (v && v in SORTS ? (v as keyof typeof SORTS) : null)),
  page: z
    .string()
    .optional()
    .transform((v) => (v && /^\d+$/.test(v) ? Math.max(1, Math.min(Number(v), 500)) : 1)),
});

export type DiscoverParams = z.output<typeof discoverParamsSchema>;

/** Parses URL search params leniently: bad values are dropped, never errors. */
export function parseDiscoverParams(raw: Record<string, string | string[] | undefined>): DiscoverParams {
  const parsed = discoverParamsSchema.safeParse(raw);
  return parsed.success ? parsed.data : discoverParamsSchema.parse({});
}

export function effectiveSort(p: DiscoverParams): keyof typeof SORTS {
  return p.sort ?? (p.q ? "relevance" : "match");
}

/** Arguments for the search_opportunities database function. */
export function toSearchArgs(p: DiscoverParams) {
  const sort = effectiveSort(p);
  const byMatch = sort === "match";
  // "developer Lagos": search "developer" in jobs located in Lagos.
  const where = extractPlace(p.q);
  // A chosen country wins over a region chip; the Remote chip means remote work anywhere.
  const region = p.region ? REGIONS[p.region] : null;
  const regionCountries = region?.countries ? [...region.countries] : null;
  const work = p.region === "remote" ? [...new Set([...p.work, "remote" as const])] : p.work;
  return {
    p_query: where.rest || null,
    p_place: where.place,
    p_categories: p.type.length ? p.type : null,
    // A job giving only a city (no on-site/remote stated) counts as on-site.
    p_arrangements: work.length ? (work.includes("on_site") ? [...work, "unspecified"] : work) : null,
    p_countries: p.country ? [p.country] : regionCountries ?? (where.country ? [where.country] : null),
    p_employment_types: p.etype.length ? p.etype : null,
    p_seniority: p.level.length ? p.level : null,
    p_min_salary: p.minSalary && p.currency ? p.minSalary : null,
    p_salary_currency: p.minSalary && p.currency ? p.currency : null,
    p_min_budget: p.minBudget,
    p_posted_within_days: p.posted,
    p_sponsorship_only: p.sponsorship,
    p_has_deadline: p.deadline,
    p_source_keys: p.source.length ? p.source : null,
    p_sort: byMatch ? "newest" : sort,
    p_limit: byMatch ? MATCH_POOL : PAGE_SIZE,
    p_offset: byMatch ? 0 : (p.page - 1) * PAGE_SIZE,
  };
}

/** Rebuilds a query string, e.g. for pagination links. */
export function toQueryString(p: DiscoverParams, overrides: Partial<Record<string, string | number | null>> = {}): string {
  const qs = new URLSearchParams();
  const add = (k: string, v: unknown) => {
    if (v === null || v === undefined || v === "" || v === false) return;
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, String(x)));
    else qs.set(k, v === true ? "1" : String(v));
  };
  const base: Record<string, unknown> = { ...p, page: p.page > 1 ? p.page : null };
  for (const [k, v] of Object.entries({ ...base, ...overrides })) add(k, v);
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/** Parses a stored query string ("q=x&work=remote&work=hybrid") back into params. */
export function paramsFromQuery(query: string): DiscoverParams {
  const raw: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(query.replace(/^\?/, ""))) {
    const prev = raw[k];
    raw[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return parseDiscoverParams(raw);
}

/** A short human description of the filters, e.g. "wordpress · Remote · UK". */
export function describeSearch(p: DiscoverParams): string {
  const bits: string[] = [];
  if (p.q) bits.push(`“${p.q}”`);
  if (p.type.length) bits.push(p.type.map((t) => CATEGORY_LABELS[t] ?? t).join("/"));
  if (p.work.length) bits.push(p.work.map((w) => ARRANGEMENT_LABELS[w] ?? w).join("/"));
  if (p.region && p.region !== "remote") bits.push(REGIONS[p.region].label);
  if (p.etype.length) bits.push(p.etype.map((t) => EMPLOYMENT_TYPE_LABELS[t] ?? t).join("/"));
  if (p.level.length) bits.push(p.level.map((l) => LEVEL_LABELS[l] ?? l).join("/"));
  if (p.country) bits.push(p.country);
  if (p.minSalary && p.currency) bits.push(`${p.currency} ${p.minSalary.toLocaleString("en-GB")}+`);
  if (p.minBudget) bits.push(`budget ${p.minBudget.toLocaleString("en-GB")}+`);
  if (p.sponsorship) bits.push("visa sponsorship");
  return bits.join(" · ") || "All listings";
}

/** Makes a keyword safe to use inside a LIKE pattern. */
export function likePattern(q: string) {
  return `%${q.trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
