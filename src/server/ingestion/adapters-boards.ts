import { z } from "zod";
import { httpUrlOrNull, isoOrNull, periodFromText, positiveOrNull } from "./normalise";
import { rotatingTerms } from "@/lib/job-titles";
import type { ParsedListing, SourceAdapter } from "./types";

/**
 * Job boards and search engines: Remotive, Arbeitnow (EU + UK), and the
 * key-based Reed, Adzuna and Jooble. The key-based ones are search APIs, so
 * they are queried with a list of search terms (config.queries).
 */

const str = z.string().nullish();

/** Broad default search terms across many kinds of work. */
export const DEFAULT_QUERIES = [
  "developer", "software engineer", "WordPress", "web designer", "graphic designer", "UX designer", "data analyst",
  "digital marketing", "social media", "content writer", "copywriter", "SEO", "marketing manager", "sales",
  "customer service", "project manager", "product manager", "accountant", "administrator", "virtual assistant",
  "HR", "recruiter", "nurse", "teacher", "bar staff", "hospitality", "retail", "warehouse", "driver", "graduate", "internship",
];

/**
 * Search words for a run: the ones given (someone's own roles, or a search),
 * else a rotating slice of every kind of job (see job-titles.ts), sized for
 * each site's limits. config.perRun overrides the slice size.
 */
function queries(config: Record<string, unknown>, perRun = 40): string[] {
  const q = Array.isArray(config.queries) ? config.queries.filter((x): x is string => typeof x === "string" && x.trim().length > 1) : [];
  if (q.length) return q.slice(0, 60);
  const size = typeof config.perRun === "number" && config.perRun > 0 ? Math.min(config.perRun, 200) : perRun;
  return rotatingTerms(size);
}

function locations(config: Record<string, unknown>, fallback: string[]): string[] {
  const l = Array.isArray(config.locations) ? config.locations.filter((x): x is string => typeof x === "string") : [];
  return (l.length ? l : fallback).slice(0, 10);
}

/**
 * Places Jooble is searched in. A few are searched every run (Nigeria, the
 * UK, remote); African cities rotate, a couple each run, so each is covered
 * every few days without going over Jooble's limits.
 */
export const JOOBLE_ALWAYS = ["Nigeria", "United Kingdom", "Remote"];
export const JOOBLE_ROTATING = ["Lagos", "Abuja", "Port Harcourt", "Ibadan", "Kano", "Enugu", "Accra", "Nairobi", "Johannesburg", "Cape Town", "Kigali", "Kampala", "Cairo", "Casablanca", "Dar es Salaam", "Addis Ababa"];
export function joobleLocations(now = new Date()): string[] {
  const slot = Math.floor(now.getTime() / (12 * 3_600_000));
  const pick = [0, 1].map((i) => JOOBLE_ROTATING[(slot * 2 + i) % JOOBLE_ROTATING.length]!);
  return [...JOOBLE_ALWAYS, ...pick];
}

function collect<T>(items: unknown[], schema: z.ZodType<T>, map: (r: T) => ParsedListing | null): { out: ParsedListing[]; invalid: number } {
  const out: ParsedListing[] = [];
  let invalid = 0;
  for (const item of items) {
    const parsed = schema.safeParse(item);
    const listing = parsed.success ? map(parsed.data) : null;
    if (listing) out.push(listing);
    else invalid++;
  }
  return { out, invalid };
}

/** "dd/mm/yyyy" (Reed) -> ISO. */
function ukDate(value: string | null | undefined): string | null {
  const m = value?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? isoOrNull(`${m[3]}-${m[2]}-${m[1]}T00:00:00Z`) : isoOrNull(value);
}

// ---------------------------------------------------------------------------
// Remotive — https://remotive.com/api/remote-jobs (no key, ≤4 fetches/day)
// ---------------------------------------------------------------------------
const remotiveJob = z.object({
  id: z.union([z.number(), z.string()]),
  url: z.string(),
  title: z.string().min(1),
  company_name: str,
  category: str,
  tags: z.array(z.string()).nullish(),
  job_type: str,
  publication_date: str,
  candidate_required_location: str,
  salary: str,
  description: str,
});

export const remotive: SourceAdapter = {
  key: "remotive",
  completeFeed: false,
  maxAgeDays: 21,
  async fetchListings(_config, fetchJson, log) {
    const data = (await fetchJson("https://remotive.com/api/remote-jobs")) as { jobs?: unknown[] };
    if (!Array.isArray(data?.jobs)) throw new Error("Remotive: unexpected response shape");
    const { out, invalid } = collect(data.jobs, remotiveJob, (j) => {
      const url = httpUrlOrNull(j.url);
      if (!url) return null;
      return {
        externalId: String(j.id),
        externalUrl: url,
        title: j.title,
        organisationName: j.company_name ?? null,
        descriptionHtml: j.description ?? null,
        locationText: j.candidate_required_location ? `Remote (${j.candidate_required_location})` : "Remote",
        remote: true,
        employmentTypeText: j.job_type?.replace(/_/g, " ") ?? null,
        industry: j.category ?? null,
        tags: j.tags ?? [],
        publishedAt: isoOrNull(j.publication_date),
        // Remotive requires linking back to its listing and naming it as the source.
        originalUrl: url,
        applyUrl: url,
        raw: j,
      };
    });
    if (invalid) log(`Remotive: skipped ${invalid} malformed listing(s)`);
    return out;
  },
};

// ---------------------------------------------------------------------------
// Arbeitnow — https://www.arbeitnow.com/api/job-board-api (EU), .co.uk (UK)
// ---------------------------------------------------------------------------
const arbeitnowJob = z.object({
  slug: z.string(),
  company_name: str,
  title: z.string().min(1),
  description: str,
  remote: z.boolean().nullish(),
  url: z.string(),
  tags: z.array(z.string()).nullish(),
  job_types: z.array(z.string()).nullish(),
  location: str,
  created_at: z.union([z.number(), z.string()]).nullish(),
});
const arbeitnowPage = z.object({ data: z.array(z.unknown()), links: z.object({ next: z.string().nullish() }).partial().nullish() });

function arbeitnowAdapter(key: string, base: string, label: string, countryHint: string | null): SourceAdapter {
  return {
    key,
    completeFeed: false,
    maxAgeDays: 21,
    async fetchListings(_config, fetchJson, log) {
      const items: unknown[] = [];
      let next: string | null | undefined = `${base}/api/job-board-api`;
      for (let page = 0; next && page < 10; page++) {
        const parsed = arbeitnowPage.safeParse(await fetchJson(next));
        if (!parsed.success) throw new Error(`${label}: unexpected response shape`);
        items.push(...parsed.data.data);
        const candidate = parsed.data.links?.next;
        next = candidate && candidate.startsWith(base) ? candidate : null;
      }
      const { out, invalid } = collect(items, arbeitnowJob, (j) => {
        const url = httpUrlOrNull(j.url);
        if (!url) return null;
        return {
          externalId: j.slug,
          externalUrl: url,
          title: j.title,
          organisationName: j.company_name ?? null,
          descriptionHtml: j.description ?? null,
          locationText: j.location ?? null,
          remote: j.remote ?? null,
          countryHint: j.remote ? null : countryHint,
          employmentTypeText: (j.job_types ?? []).join(", "),
          tags: j.tags ?? [],
          publishedAt: isoOrNull(j.created_at),
          originalUrl: url,
          applyUrl: url,
          raw: j,
        };
      });
      if (invalid) log(`${label}: skipped ${invalid} malformed listing(s)`);
      return out;
    },
  };
}

export const arbeitnow = arbeitnowAdapter("arbeitnow", "https://www.arbeitnow.com", "Arbeitnow", null);
export const arbeitnowUk = arbeitnowAdapter("arbeitnow_uk", "https://www.arbeitnow.co.uk", "Arbeitnow UK", "GB");

// ---------------------------------------------------------------------------
// Reed (UK) — https://www.reed.co.uk/api/1.0/search  (Basic auth: key as username)
// ---------------------------------------------------------------------------
const reedJob = z.object({
  jobId: z.number(),
  employerName: str,
  jobTitle: z.string().min(1),
  locationName: str,
  minimumSalary: z.number().nullish(),
  maximumSalary: z.number().nullish(),
  currency: str,
  expirationDate: str,
  date: str,
  jobDescription: str,
  jobUrl: z.string(),
});

export const reed: SourceAdapter = {
  key: "reed",
  completeFeed: false,
  maxAgeDays: 14,
  requiredEnv: ["REED_API_KEY"],
  async fetchListings(config, fetchJson, log, fail) {
    const auth = `Basic ${Buffer.from(`${process.env.REED_API_KEY}:`).toString("base64")}`;
    const items: unknown[] = [];
    for (const q of queries(config, 50)) {
      try {
        const data = (await fetchJson(`https://www.reed.co.uk/api/1.0/search?keywords=${encodeURIComponent(q)}&resultsToTake=100`, { headers: { Authorization: auth } })) as { results?: unknown[] };
        if (Array.isArray(data?.results)) items.push(...data.results);
      } catch (error) {
        (fail ?? log)(`Reed "${q}": ${(error as Error).message}`);
        if (/ 401 | 403 /.test(` ${(error as Error).message} `)) break; // bad key: stop early
      }
    }
    const { out, invalid } = collect(items, reedJob, (j) => {
      const url = httpUrlOrNull(j.jobUrl);
      if (!url) return null;
      const min = positiveOrNull(j.minimumSalary);
      const max = positiveOrNull(j.maximumSalary);
      return {
        externalId: String(j.jobId),
        externalUrl: url,
        title: j.jobTitle,
        organisationName: j.employerName ?? null,
        descriptionHtml: j.jobDescription ?? null,
        locationText: j.locationName ?? null,
        remote: /remote/i.test(j.locationName ?? "") ? true : null,
        countryHint: "GB",
        city: j.locationName && !/remote/i.test(j.locationName) ? j.locationName : null,
        // Reed doesn't state the pay period; salaries above 1,000 are yearly in practice.
        salary: min || max ? { min, max, currency: j.currency ?? "GBP", period: (max ?? min ?? 0) > 1000 ? "year" : null } : null,
        publishedAt: ukDate(j.date),
        expiresAt: ukDate(j.expirationDate),
        originalUrl: url,
        applyUrl: url,
        raw: j,
      };
    });
    if (invalid) log(`Reed: skipped ${invalid} malformed listing(s)`);
    return out;
  },
};

// ---------------------------------------------------------------------------
// Adzuna — https://api.adzuna.com/v1/api/jobs/{country}/search/{page}
// ---------------------------------------------------------------------------
const ADZUNA_CURRENCY: Record<string, string> = {
  gb: "GBP", us: "USD", ca: "CAD", au: "AUD", nz: "NZD", za: "ZAR", in: "INR", sg: "SGD",
  de: "EUR", fr: "EUR", nl: "EUR", it: "EUR", es: "EUR", at: "EUR", be: "EUR", pl: "PLN", br: "BRL", mx: "MXN", ch: "CHF",
};
const adzunaJob = z.object({
  id: z.union([z.string(), z.number()]),
  title: z.string().min(1),
  description: str,
  created: str,
  redirect_url: z.string(),
  company: z.object({ display_name: str }).nullish(),
  location: z.object({ display_name: str, area: z.array(z.string()).nullish() }).nullish(),
  salary_min: z.number().nullish(),
  salary_max: z.number().nullish(),
  salary_is_predicted: z.union([z.string(), z.number()]).nullish(),
  contract_time: str,
  contract_type: str,
  category: z.object({ label: str }).nullish(),
});

export const adzuna: SourceAdapter = {
  key: "adzuna",
  completeFeed: false,
  maxAgeDays: 14,
  requiredEnv: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"],
  async fetchListings(config, fetchJson, log, fail) {
    const countries = locations(config, ["gb"]).map((c) => c.toLowerCase()).filter((c) => c in ADZUNA_CURRENCY);
    const out: ParsedListing[] = [];
    let invalid = 0;
    for (const country of countries) {
      for (const q of queries(config, 12)) {
        const url = new URL(`https://api.adzuna.com/v1/api/jobs/${country}/search/1`);
        url.searchParams.set("app_id", process.env.ADZUNA_APP_ID!);
        url.searchParams.set("app_key", process.env.ADZUNA_APP_KEY!);
        url.searchParams.set("what", q);
        url.searchParams.set("results_per_page", "50");
        url.searchParams.set("max_days_old", "30");
        try {
          const data = (await fetchJson(url.toString())) as { results?: unknown[] };
          const r = collect(Array.isArray(data?.results) ? data.results : [], adzunaJob, (j) => {
            const link = httpUrlOrNull(j.redirect_url);
            if (!link) return null;
            // Adzuna marks estimated salaries; we only keep salaries the advert states.
            const predicted = String(j.salary_is_predicted ?? "0") === "1";
            const min = predicted ? null : positiveOrNull(j.salary_min);
            const max = predicted ? null : positiveOrNull(j.salary_max);
            return {
              externalId: `${country}:${j.id}`,
              externalUrl: link,
              title: j.title,
              organisationName: j.company?.display_name ?? null,
              descriptionHtml: j.description ?? null,
              locationText: j.location?.display_name ?? null,
              remote: /remote|work from home/i.test(`${j.title} ${j.location?.display_name ?? ""}`) ? true : null,
              countryHint: country.toUpperCase() === "GB" ? "GB" : country.toUpperCase(),
              city: j.location?.area?.[j.location.area.length - 1] ?? null,
              employmentTypeText: [j.contract_time, j.contract_type].filter(Boolean).join(" ").replace(/_/g, " "),
              industry: j.category?.label ?? null,
              salary: min || max ? { min, max, currency: ADZUNA_CURRENCY[country]!, period: "year" } : null,
              publishedAt: isoOrNull(j.created),
              originalUrl: link,
              applyUrl: link,
              raw: j,
            };
          });
          out.push(...r.out);
          invalid += r.invalid;
        } catch (error) {
          (fail ?? log)(`Adzuna ${country} "${q}": ${(error as Error).message}`);
          // Bad key, or Jooble saying "too many requests": stop now and keep what we have.
          if (/ 401 | 403 | 429 /.test(` ${(error as Error).message} `)) return out;
        }
      }
    }
    if (invalid) log(`Adzuna: skipped ${invalid} malformed listing(s)`);
    return out;
  },
};

// ---------------------------------------------------------------------------
// Jooble — POST https://jooble.org/api/{key}  (worldwide, incl. Nigeria)
// ---------------------------------------------------------------------------
const joobleJob = z.object({
  id: z.union([z.string(), z.number()]),
  title: z.string().min(1),
  location: str,
  snippet: str,
  salary: str,
  source: str,
  type: str,
  link: z.string(),
  company: str,
  updated: str,
});

/** "£30,000 - £40,000 a year" -> numbers + currency + period, only when clear. */
export function parseSalaryText(text: string | null | undefined): ParsedListing["salary"] {
  if (!text) return null;
  const symbols: Record<string, string> = { "£": "GBP", $: "USD", "€": "EUR", "₦": "NGN" };
  const currency = Object.entries(symbols).find(([s]) => text.includes(s))?.[1] ?? text.match(/\b(GBP|USD|EUR|NGN|CAD|AUD|INR|ZAR|KES|GHS)\b/)?.[1] ?? null;
  const nums = [...text.replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*(k)?/gi)].map((m) => Number(m[1]) * (m[2] ? 1000 : 1)).filter((n) => n > 0);
  if (!currency || nums.length === 0) return null;
  return { min: nums[0] ?? null, max: nums[1] ?? nums[0] ?? null, currency, period: periodFromText(text) };
}

export const jooble: SourceAdapter = {
  key: "jooble",
  completeFeed: false,
  maxAgeDays: 14,
  requiredEnv: ["JOOBLE_API_KEY"],
  async fetchListings(config, fetchJson, log, fail) {
    const key = encodeURIComponent(process.env.JOOBLE_API_KEY!.trim());
    const out: ParsedListing[] = [];
    let invalid = 0;
    for (const location of Array.isArray(config.locations) && config.locations.length ? locations(config, []) : joobleLocations()) {
      for (const q of queries(config, 12)) {
        try {
          const data = (await fetchJson(`https://jooble.org/api/${key}`, { method: "POST", body: { keywords: q, location: location === "Remote" ? "" : location, page: 1 } })) as { jobs?: unknown[] };
          const r = collect(Array.isArray(data?.jobs) ? data.jobs : [], joobleJob, (j) => {
            const link = httpUrlOrNull(j.link);
            if (!link) return null;
            return {
              externalId: String(j.id),
              externalUrl: link,
              title: j.title,
              organisationName: j.company || null,
              descriptionHtml: j.snippet ?? null,
              locationText: j.location || (location === "Remote" ? "Remote" : location),
              remote: /remote/i.test(`${j.location ?? ""} ${j.title}`) ? true : null,
              countryHint: location === "Remote" ? null : location,
              employmentTypeText: j.type ?? null,
              salary: parseSalaryText(j.salary),
              publishedAt: isoOrNull(j.updated),
              originalUrl: link,
              applyUrl: link,
              raw: j,
            };
          });
          out.push(...r.out);
          invalid += r.invalid;
        } catch (error) {
          (fail ?? log)(`Jooble ${location} "${q}": ${(error as Error).message}`);
          // Bad key, or Jooble saying "too many requests": stop now and keep what we have.
          if (/ 401 | 403 | 429 /.test(` ${(error as Error).message} `)) return out;
        }
      }
    }
    if (invalid) log(`Jooble: skipped ${invalid} malformed listing(s)`);
    return out;
  },
};
