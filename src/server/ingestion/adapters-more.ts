import { z } from "zod";
import { detectCountry, httpUrlOrNull, isoOrNull, positiveOrNull } from "./normalise";
import { rotatingTerms } from "@/lib/job-titles";
import { eachLimit } from "./concurrency";
import type { ParsedListing, SourceAdapter } from "./types";

/**
 * Himalayas (free public remote-jobs API) and Workable (each company's public
 * jobs board). Both are published by their owners for job sites to use.
 */

const str = z.string().nullish();

// ---------------------------------------------------------------------------
// Himalayas — https://himalayas.app/docs/remote-jobs-api
// Rules: credit Himalayas visibly, send applicants to `applicationLink`,
// don't open their job pages (their feed only lists open jobs), poll ≤ daily.
// ---------------------------------------------------------------------------
const himalayasJob = z.object({
  guid: z.string().min(1),
  title: z.string().min(1),
  companyName: str,
  applicationLink: z.string(),
  pubDate: z.number().nullish(),
  expiryDate: z.number().nullish(),
  // Himalayas sends plain country names ("Nigeria"); older replies sent { alpha2, name }. Take either.
  locationRestrictions: z.array(z.union([z.string(), z.object({ alpha2: str, name: str }).passthrough()])).nullish(),
  minSalary: z.number().nullish(),
  maxSalary: z.number().nullish(),
  currency: str,
  description: str,
  excerpt: str,
  employmentType: str,
  seniority: z.union([z.string(), z.array(z.string())]).nullish(),
  categories: z.array(z.string()).nullish(),
});

/** African countries searched on Himalayas each run, with how many pages (20 jobs each). */
const AFRICA_COUNTRIES: [string, number][] = [["NG", 5], ["KE", 3], ["ZA", 3], ["GH", 2], ["EG", 2], ["RW", 1], ["UG", 1], ["TZ", 1], ["ET", 1], ["MA", 1]];

const unix = (s: number | null | undefined) => (s && s > 0 ? new Date(s * 1000).toISOString() : null);

const AFRICA_ORDER = AFRICA_COUNTRIES.map(([cc]) => cc);

/**
 * The country to file a remote job under. One allowed country is that country.
 * When several are allowed and one is African, it goes under that one (Nigeria
 * first), so people filtering by Nigeria or Africa see remote jobs open to them.
 */
type Restriction = string | { alpha2?: string | null; name?: string | null };

const restrictionName = (r: Restriction) => (typeof r === "string" ? r : (r.name ?? r.alpha2 ?? "")).trim();
const restrictionCode = (r: Restriction): string | null => {
  const code = typeof r === "string" ? null : r.alpha2?.toUpperCase();
  if (code && /^[A-Z]{2}$/.test(code)) return code;
  return detectCountry(restrictionName(r));
};

export function himalayasCountry(restrictions: Restriction[]): string | null {
  const codes = restrictions.map(restrictionCode).filter((c): c is string => Boolean(c));
  if (codes.length === 1) return codes[0] ?? null;
  return AFRICA_ORDER.find((cc) => codes.includes(cc)) ?? null;
}

/** "Remote (Nigeria)", "Remote (Ghana, Kenya, Nigeria)" or, for long lists, "Remote (148 countries, including Nigeria)". */
export function himalayasPlace(restrictions: Restriction[]): string {
  const names = restrictions.map(restrictionName).filter(Boolean);
  if (!names.length) return "Remote (worldwide)";
  if (names.length <= 4) return `Remote (${names.join(", ")})`;
  const codes = new Set(restrictions.map(restrictionCode));
  const african = AFRICA_ORDER.filter((cc) => codes.has(cc)).slice(0, 2);
  const label: Record<string, string> = { NG: "Nigeria", KE: "Kenya", ZA: "South Africa", GH: "Ghana", EG: "Egypt", RW: "Rwanda", UG: "Uganda", TZ: "Tanzania", ET: "Ethiopia", MA: "Morocco" };
  const incl = african.length ? `, including ${african.map((c) => label[c]).join(" and ")}` : "";
  return `Remote (${names.length} countries${incl})`;
}

export const himalayas: SourceAdapter = {
  key: "himalayas",
  completeFeed: false,
  maxAgeDays: 3,
  async fetchListings(config, fetchJson, log, fail) {
    const raw: unknown[] = [];
    const get = async (url: string) => {
      const data = (await fetchJson(url)) as { jobs?: unknown[] };
      return Array.isArray(data?.jobs) ? data.jobs : [];
    };
    // First: remote jobs open to people in Nigeria and across Africa (so they never get cut off).
    if (!config.searchOnly) {
      for (const [cc, pages] of AFRICA_COUNTRIES) {
        for (let page = 1; page <= pages; page++) {
          try {
            const jobs = await get(`https://himalayas.app/jobs/api/search?country=${cc}&exclude_worldwide=true&sort=recent&page=${page}`);
            raw.push(...jobs);
            if (jobs.length < 20) break;
          } catch (e) {
            (fail ?? log)(`Himalayas ${cc}: ${(e as Error).message}`);
            break;
          }
        }
      }
    }
    // Newest jobs across every kind of remote work (skipped for one person's search).
    let offset = 0;
    for (let page = 0; page < (config.searchOnly ? 0 : 15); page++) {
      try {
        const jobs = await get(`https://himalayas.app/jobs/api?limit=20&offset=${offset}`);
        raw.push(...jobs);
        if (!jobs.length) break;
        offset += jobs.length;
      } catch (e) {
        (fail ?? log)(`Himalayas browse: ${(e as Error).message}`);
        break;
      }
    }
    // Plus each search word (people's own roles first).
    const qs = Array.isArray(config.queries) && config.queries.length ? (config.queries as string[]) : rotatingTerms(30);
    for (const q of qs.slice(0, 40)) {
      try {
        raw.push(...(await get(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&sort=recent&page=1`)));
      } catch (e) {
        (fail ?? log)(`Himalayas "${q}": ${(e as Error).message}`);
        if (/ 429 /.test(` ${(e as Error).message} `)) break;
      }
    }
    const out: ParsedListing[] = [];
    let invalid = 0;
    for (const item of raw) {
      const p = himalayasJob.safeParse(item);
      const j = p.success ? p.data : null;
      const link = j ? httpUrlOrNull(j.applicationLink) : null;
      if (!j || !link) {
        invalid++;
        continue;
      }
      const expires = unix(j.expiryDate);
      if (expires && Date.parse(expires) < Date.now()) continue;
      const restrictions = j.locationRestrictions ?? [];
      out.push({
        externalId: j.guid,
        externalUrl: link,
        title: j.title,
        organisationName: j.companyName ?? null,
        descriptionHtml: j.description ?? j.excerpt ?? null,
        locationText: himalayasPlace(restrictions),
        remote: true,
        countryHint: himalayasCountry(restrictions),
        employmentTypeText: j.employmentType ?? null,
        seniorityText: Array.isArray(j.seniority) ? (j.seniority[0] ?? null) : (j.seniority ?? null),
        tags: j.categories ?? [],
        salary: j.minSalary || j.maxSalary ? { min: positiveOrNull(j.minSalary), max: positiveOrNull(j.maxSalary), currency: j.currency ?? null, period: "year" } : null,
        publishedAt: unix(j.pubDate),
        expiresAt: expires,
        originalUrl: link,
        applyUrl: link,
        raw: j,
      });
    }
    if (invalid) log(`Himalayas: skipped ${invalid} malformed listing(s)`);
    return out;
  },
};

// ---------------------------------------------------------------------------
// Workable — https://apply.workable.com/api/v1/widget/accounts/{slug}?details=true
// One call returns every published job at that company.
// ---------------------------------------------------------------------------
const workableJob = z.object({
  title: z.string().min(1),
  shortcode: z.string().min(1),
  employment_type: str,
  telecommuting: z.boolean().nullish(),
  department: str,
  url: str,
  application_url: str,
  shortlink: str,
  published_on: str,
  created_at: str,
  country: str,
  city: str,
  state: str,
  description: str,
  industry: str,
  locations: z.array(z.object({ country: str, countryCode: str, city: str, region: str }).passthrough()).nullish(),
});

/** Pause before each Workable account (tests set it to 0). */
export let WORKABLE_GAP_MS = 800;
export function setWorkableGap(ms: number) {
  WORKABLE_GAP_MS = ms;
}

export const workable: SourceAdapter = {
  key: "workable",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const accounts = (Array.isArray(config.accounts) ? config.accounts : [])
      .map((a) => (typeof a === "string" ? { id: a } : (a as { id?: string; name?: string })))
      .filter((a): a is { id: string; name?: string } => typeof a?.id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(a.id));
    // Workable turns away bursts (429), so: one account at a time with a short
    // gap, and boards that worked last time first (failing ones last).
    const fails = (config.boardFails as Record<string, number> | undefined) ?? {};
    accounts.sort((a, b) => (fails[a.id.toLowerCase()] ?? 0) - (fails[b.id.toLowerCase()] ?? 0));
    const out: ParsedListing[] = [];
    await eachLimit(accounts, 1, async (acct) => {
      try {
        await new Promise((r) => setTimeout(r, WORKABLE_GAP_MS));
        const data = (await fetchJson(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(acct.id)}?details=true`)) as { name?: string; jobs?: unknown[] };
        const jobs = Array.isArray(data?.jobs) ? data.jobs.slice(0, 500) : [];
        for (const item of jobs) {
          const p = workableJob.safeParse(item);
          if (!p.success) continue;
          const j = p.data;
          const url = httpUrlOrNull(j.url) ?? httpUrlOrNull(j.shortlink) ?? httpUrlOrNull(`https://apply.workable.com/${acct.id}/j/${j.shortcode}/`);
          if (!url) continue;
          const loc = j.locations?.[0];
          const city = j.city ?? loc?.city ?? null;
          const country = j.country ?? loc?.country ?? null;
          out.push({
            externalId: `${acct.id}:${j.shortcode}`,
            externalUrl: url,
            title: j.title,
            organisationName: data.name ?? acct.name ?? acct.id,
            descriptionHtml: j.description ?? null,
            locationText: [city, j.state, country].filter(Boolean).join(", ") || null,
            remote: j.telecommuting ?? null,
            city,
            countryHint: loc?.countryCode ?? null,
            employmentTypeText: j.employment_type ?? null,
            industry: j.industry ?? j.department ?? null,
            publishedAt: isoOrNull(j.published_on) ?? isoOrNull(j.created_at),
            originalUrl: url,
            applyUrl: httpUrlOrNull(j.application_url) ?? url,
            raw: j,
          });
        }
      } catch (e) {
        (fail ?? log)(`Workable/${acct.id}: ${(e as Error).message}`, acct.id);
      }
    });
    return out;
  },
};
