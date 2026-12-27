import { z } from "zod";
import { httpUrlOrNull, isoOrNull, periodFromText, positiveOrNull } from "./normalise";
import { adzuna, arbeitnow, arbeitnowUk, jooble, reed, remotive } from "./adapters-boards";
import { himalayas, workable } from "./adapters-more";
import { breezy, personio, recruitee, usajobs } from "./adapters-ats";
import { jobtech, reliefweb, weworkremotely } from "./adapters-world";
import { eachLimit } from "./concurrency";
import type { FetchJson, ParsedListing, SourceAdapter } from "./types";

/**
 * One adapter per source. Each validates the raw response with Zod and
 * returns ParsedListings; anything malformed is skipped, never guessed.
 */

const str = z.string().nullish();
const MAX_PER_BOARD = 500;
const SR_MAX_PER_COMPANY = 100;
/** Company boards loaded at once (there can be hundreds). */
const BOARD_CONCURRENCY = 8;


function validListings(items: unknown[], schema: z.ZodType, map: (r: never) => ParsedListing | null, log: (m: string) => void, label: string) {
  const out: ParsedListing[] = [];
  let invalid = 0;
  for (const item of items) {
    const parsed = schema.safeParse(item);
    const listing = parsed.success ? map(parsed.data as never) : null;
    if (listing) out.push(listing);
    else invalid++;
  }
  if (invalid) log(`${label}: skipped ${invalid} malformed listing(s)`);
  return out;
}

function boardList(config: Record<string, unknown>, key: string): { id: string; name?: string; region?: string }[] {
  const raw = config[key];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((b) => (typeof b === "string" ? { id: b } : b && typeof b === "object" ? (b as { id?: string; token?: string; slug?: string; name?: string; region?: string }) : null))
    .filter((b): b is { id?: string; token?: string; slug?: string; name?: string; region?: string } => Boolean(b))
    .map((b) => ({ id: String(b.id ?? b.token ?? b.slug ?? ""), name: b.name, region: b.region }))
    .filter((b) => /^[A-Za-z0-9_.-]{1,100}$/.test(b.id));
}

/** Runs one board; a failing board is reported and skipped. */
async function perBoard<T>(label: string, fail: ((m: string, boardId?: string) => void) | undefined, log: (m: string) => void, fn: () => Promise<T[]>): Promise<T[]> {
  try {
    return await fn();
  } catch (error) {
    const msg = `${label}: ${(error as Error).message}`;
    if (fail) fail(msg, label.split("/")[1]);
    else log(msg);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Remote OK — https://remoteok.com/api
// ---------------------------------------------------------------------------
const remoteOkJob = z.object({
  id: z.union([z.string(), z.number()]),
  position: z.string().min(1),
  company: str,
  description: str,
  location: str,
  tags: z.array(z.string()).nullish(),
  date: str,
  epoch: z.number().nullish(),
  salary_min: z.number().nullish(),
  salary_max: z.number().nullish(),
  url: z.string(),
});

export const remoteOk: SourceAdapter = {
  key: "remoteok",
  completeFeed: false,
  maxAgeDays: 30,
  async fetchListings(_config, fetchJson, log) {
    const data = await fetchJson("https://remoteok.com/api");
    if (!Array.isArray(data)) throw new Error("Remote OK: unexpected response shape");
    // First element is the legal notice, not a job.
    const jobs = data.filter((d) => d && typeof d === "object" && "position" in d);
    return validListings(jobs, remoteOkJob, (j: z.infer<typeof remoteOkJob>) => {
      const url = httpUrlOrNull(j.url);
      if (!url) return null;
      const min = positiveOrNull(j.salary_min);
      const max = positiveOrNull(j.salary_max);
      return {
        externalId: String(j.id),
        externalUrl: url,
        title: j.position,
        organisationName: j.company ?? null,
        descriptionHtml: j.description ?? null,
        locationText: j.location || "Remote",
        remote: true,
        tags: j.tags ?? [],
        salary: min || max ? { min, max, currency: "USD", period: "year" } : null,
        publishedAt: isoOrNull(j.date) ?? isoOrNull(j.epoch),
        // Attribution: both links go to the Remote OK listing (followed link required).
        originalUrl: url,
        applyUrl: url,
        raw: j,
      };
    }, log, "Remote OK");
  },
};

// ---------------------------------------------------------------------------
// Jobicy — https://jobicy.com/api/jobs (cursor pagination, last 7 days)
// ---------------------------------------------------------------------------
const jobicyJob = z.object({
  id: z.union([z.string(), z.number()]),
  url: z.string(),
  jobTitle: z.string().min(1),
  companyName: str,
  jobIndustry: z.array(z.string()).nullish(),
  jobType: z.array(z.string()).nullish(),
  jobGeo: str,
  jobLevel: str,
  jobDescription: str,
  pubDate: str,
  expiryDate: str,
  salaryMin: z.union([z.number(), z.string()]).nullish(),
  salaryMax: z.union([z.number(), z.string()]).nullish(),
  salaryCurrency: str,
  salaryPeriod: str,
});
const jobicyPage = z.object({ jobs: z.array(z.unknown()), nextCursor: z.string().nullish(), hasMore: z.boolean().nullish() });

export const jobicy: SourceAdapter = {
  key: "jobicy",
  completeFeed: false,
  maxAgeDays: 14,
  async fetchListings(_config, fetchJson, log) {
    const items: unknown[] = [];
    let cursor: string | null | undefined;
    for (let page = 0; page < 20; page++) {
      const url = new URL("https://jobicy.com/api/jobs");
      url.searchParams.set("count", "100");
      if (cursor) url.searchParams.set("cursor", cursor);
      const parsed = jobicyPage.safeParse(await fetchJson(url.toString()));
      if (!parsed.success) throw new Error("Jobicy: unexpected response shape");
      items.push(...parsed.data.jobs);
      cursor = parsed.data.nextCursor;
      if (!parsed.data.hasMore || !cursor) break;
    }
    return validListings(items, jobicyJob, (j: z.infer<typeof jobicyJob>) => {
      const url = httpUrlOrNull(j.url);
      if (!url) return null;
      const min = positiveOrNull(j.salaryMin);
      const max = positiveOrNull(j.salaryMax);
      return {
        externalId: String(j.id),
        externalUrl: url,
        title: j.jobTitle,
        organisationName: j.companyName ?? null,
        descriptionHtml: j.jobDescription ?? null,
        locationText: j.jobGeo ? `Remote (${j.jobGeo.replace(/\s+/g, " ").trim()})` : "Remote",
        remote: true,
        countryHint: null,
        employmentTypeText: (j.jobType ?? []).join(", "),
        seniorityText: j.jobLevel && j.jobLevel !== "Any" ? j.jobLevel : null,
        industry: j.jobIndustry?.[0] ?? null,
        salary: (min || max) && j.salaryCurrency ? { min, max, currency: j.salaryCurrency.toUpperCase(), period: periodFromText(j.salaryPeriod) ?? "year" } : null,
        publishedAt: isoOrNull(j.pubDate),
        expiresAt: isoOrNull(j.expiryDate),
        // Jobicy requires apply links to point to its job page.
        originalUrl: url,
        applyUrl: url,
        raw: j,
      };
    }, log, "Jobicy");
  },
};

// ---------------------------------------------------------------------------
// Greenhouse — https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true
// ---------------------------------------------------------------------------
const greenhouseJob = z.object({
  id: z.union([z.number(), z.string()]),
  title: z.string().min(1),
  absolute_url: z.string(),
  updated_at: str,
  first_published: str,
  location: z.object({ name: str }).nullish(),
  content: str,
  company_name: str,
  departments: z.array(z.object({ name: str })).nullish(),
});

// Boards on Greenhouse's EU servers (job-boards.eu.greenhouse.io) have no
// boards-api. Their public board page serves the same list as JSON (?_data=),
// and each job's page serves its description. Config: { id, region: "eu" }.
const EU_HOST = "https://job-boards.eu.greenhouse.io";
const EU_LIST_ROUTE = encodeURIComponent("routes/$url_token");
const EU_JOB_ROUTE = encodeURIComponent("routes/$url_token_.jobs_.$job_post_id");
const EU_MAX_PAGES = 5;
const EU_MAX_JOBS = 150;

const greenhouseEuJob = z.object({
  id: z.union([z.number(), z.string()]),
  title: z.string().min(1),
  absolute_url: z.string(),
  location: str,
  published_at: str,
  updated_at: str,
  department: z.object({ name: str }).nullish(),
});
type GreenhouseEuJob = z.infer<typeof greenhouseEuJob>;

export async function greenhouseEuBoard(boardId: string, boardName: string | undefined, fetchJson: FetchJson, log: (m: string) => void): Promise<ParsedListing[]> {
  const token = encodeURIComponent(boardId);
  const jobs: unknown[] = [];
  let company: string | undefined;
  for (let page = 1; page <= EU_MAX_PAGES && jobs.length < EU_MAX_JOBS; page++) {
    const data = (await fetchJson(`${EU_HOST}/${token}?page=${page}&_data=${EU_LIST_ROUTE}`, { headers: { accept: "application/json" } })) as {
      jobPosts?: { data?: unknown[]; total_pages?: number };
      board?: { name?: string };
    };
    company ??= data?.board?.name;
    const rows = Array.isArray(data?.jobPosts?.data) ? data.jobPosts.data : [];
    jobs.push(...rows);
    if (!rows.length || page >= (data?.jobPosts?.total_pages ?? 1)) break;
  }
  const parsed = validListings(jobs.slice(0, EU_MAX_JOBS), greenhouseEuJob, (j: GreenhouseEuJob) => {
    const url = httpUrlOrNull(j.absolute_url);
    if (!url) return null;
    return {
      externalId: `${boardId}:${j.id}`,
      externalUrl: url,
      title: j.title,
      organisationName: company ?? boardName ?? boardId,
      descriptionHtml: null,
      locationText: j.location ?? null,
      remote: null,
      industry: j.department?.name ?? null,
      publishedAt: isoOrNull(j.published_at) ?? isoOrNull(j.updated_at),
      originalUrl: url,
      applyUrl: url,
      raw: {},
    } satisfies ParsedListing;
  }, log, `Greenhouse EU/${boardId}`);
  // Descriptions, a few at a time. A job whose page fails keeps its listing.
  await eachLimit(parsed, 4, async (listing) => {
    const id = listing.externalId.split(":")[1] ?? "";
    try {
      const d = (await fetchJson(`${EU_HOST}/${token}/jobs/${encodeURIComponent(id)}?_data=${EU_JOB_ROUTE}`, { headers: { accept: "application/json" } })) as {
        jobPost?: { content?: string; introduction?: string; conclusion?: string };
      };
      const jp = d?.jobPost;
      const html = [jp?.introduction, jp?.content, jp?.conclusion].filter((x): x is string => typeof x === "string" && x.trim() !== "").join("\n");
      if (html) listing.descriptionHtml = html;
    } catch {
      // Keep the listing without a description.
    }
  });
  return parsed;
}

export const greenhouse: SourceAdapter = {
  key: "greenhouse",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(boardList(config, "boards"), BOARD_CONCURRENCY, async (board) => {
      out.push(...(await perBoard(`Greenhouse/${board.id}`, fail, log, async () => {
      if (board.region === "eu") return greenhouseEuBoard(board.id, board.name, fetchJson, log);
      const data = (await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.id)}/jobs?content=true`)) as { jobs?: unknown[] };
      const jobs = Array.isArray(data?.jobs) ? data.jobs.slice(0, MAX_PER_BOARD) : [];
      return (
        validListings(jobs, greenhouseJob, (j: z.infer<typeof greenhouseJob>) => {
          const url = httpUrlOrNull(j.absolute_url);
          if (!url) return null;
          return {
            externalId: `${board.id}:${j.id}`,
            externalUrl: url,
            title: j.title,
            organisationName: j.company_name ?? board.name ?? board.id,
            descriptionHtml: j.content ?? null,
            locationText: j.location?.name ?? null,
            remote: null,
            industry: j.departments?.[0]?.name ?? null,
            publishedAt: isoOrNull(j.first_published) ?? isoOrNull(j.updated_at),
            originalUrl: url,
            applyUrl: url,
            raw: j,
          };
        }, log, `Greenhouse/${board.id}`)
      );
      })));
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// Lever — https://api.lever.co/v0/postings/{site}?mode=json (EU: api.eu.lever.co)
// ---------------------------------------------------------------------------
const leverPosting = z.object({
  id: z.string(),
  text: z.string().min(1),
  hostedUrl: z.string(),
  applyUrl: str,
  createdAt: z.number().nullish(),
  categories: z.object({ location: str, commitment: str, team: str, department: str }).partial().nullish(),
  workplaceType: str,
  country: str,
  description: str,
  descriptionPlain: str,
  lists: z.array(z.object({ text: str, content: str })).nullish(),
  additional: str,
  salaryRange: z.object({ min: z.number().nullish(), max: z.number().nullish(), currency: str, interval: str }).nullish(),
});

export const lever: SourceAdapter = {
  key: "lever",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(boardList(config, "sites"), BOARD_CONCURRENCY, async (site) => {
      out.push(...(await perBoard(`Lever/${site.id}`, fail, log, async () => {
      const host = site.region === "eu" ? "api.eu.lever.co" : "api.lever.co";
      const data = await fetchJson(`https://${host}/v0/postings/${encodeURIComponent(site.id)}?mode=json`);
      const postings = Array.isArray(data) ? data.slice(0, MAX_PER_BOARD) : [];
      return (
        validListings(postings, leverPosting, (p: z.infer<typeof leverPosting>) => {
          const url = httpUrlOrNull(p.hostedUrl);
          if (!url) return null;
          const html = [p.description, ...(p.lists ?? []).map((l) => `<h3>${l.text ?? ""}</h3><ul>${l.content ?? ""}</ul>`), p.additional]
            .filter(Boolean)
            .join("\n");
          const wt = (p.workplaceType ?? "").toLowerCase();
          return {
            externalId: `${site.id}:${p.id}`,
            externalUrl: url,
            title: p.text,
            organisationName: site.name ?? site.id,
            descriptionHtml: html || p.descriptionPlain || null,
            locationText: p.categories?.location ?? null,
            remote: wt === "remote" ? true : wt === "on-site" || wt === "onsite" ? false : null,
            hybrid: wt === "hybrid",
            countryHint: p.country ?? null,
            employmentTypeText: p.categories?.commitment ?? null,
            industry: p.categories?.department ?? p.categories?.team ?? null,
            salary:
              p.salaryRange && (p.salaryRange.min || p.salaryRange.max)
                ? { min: positiveOrNull(p.salaryRange.min), max: positiveOrNull(p.salaryRange.max), currency: p.salaryRange.currency?.toUpperCase() ?? null, period: periodFromText(p.salaryRange.interval) }
                : null,
            publishedAt: isoOrNull(p.createdAt),
            originalUrl: url,
            applyUrl: httpUrlOrNull(p.applyUrl) ?? url,
            raw: p,
          };
        }, log, `Lever/${site.id}`)
      );
      })));
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// Ashby — https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true
// ---------------------------------------------------------------------------
const ashbyComponent = z.object({
  compensationType: str,
  interval: str,
  currencyCode: str,
  minValue: z.number().nullish(),
  maxValue: z.number().nullish(),
});
const ashbyJob = z.object({
  id: z.string(),
  title: z.string().min(1),
  location: str,
  department: str,
  employmentType: str,
  isRemote: z.boolean().nullish(),
  workplaceType: str,
  isListed: z.boolean().nullish(),
  publishedAt: str,
  jobUrl: z.string(),
  applyUrl: str,
  descriptionHtml: str,
  address: z.object({ postalAddress: z.object({ addressCountry: str, addressLocality: str }).partial().nullish() }).nullish(),
  compensation: z.object({ summaryComponents: z.array(ashbyComponent).nullish() }).nullish(),
});

export const ashby: SourceAdapter = {
  key: "ashby",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(boardList(config, "boards"), BOARD_CONCURRENCY, async (board) => {
      out.push(...(await perBoard(`Ashby/${board.id}`, fail, log, async () => {
      const data = (await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.id)}?includeCompensation=true`)) as { jobs?: unknown[] };
      const jobs = Array.isArray(data?.jobs) ? data.jobs.slice(0, MAX_PER_BOARD) : [];
      return (
        validListings(jobs, ashbyJob, (j: z.infer<typeof ashbyJob>) => {
          if (j.isListed === false) return null;
          const url = httpUrlOrNull(j.jobUrl);
          if (!url) return null;
          const salary = j.compensation?.summaryComponents?.find((c) => c.compensationType === "Salary");
          const wt = (j.workplaceType ?? "").toLowerCase();
          return {
            externalId: `${board.id}:${j.id}`,
            externalUrl: url,
            title: j.title,
            organisationName: board.name ?? board.id,
            descriptionHtml: j.descriptionHtml ?? null,
            locationText: j.location ?? null,
            remote: j.isRemote ?? (wt === "remote" ? true : null),
            hybrid: wt === "hybrid",
            countryHint: j.address?.postalAddress?.addressCountry ?? null,
            city: j.address?.postalAddress?.addressLocality ?? null,
            employmentTypeText: j.employmentType ?? null,
            industry: j.department ?? null,
            salary:
              salary && (salary.minValue || salary.maxValue)
                ? { min: positiveOrNull(salary.minValue), max: positiveOrNull(salary.maxValue), currency: salary.currencyCode?.toUpperCase() ?? null, period: periodFromText(salary.interval) }
                : null,
            publishedAt: isoOrNull(j.publishedAt),
            originalUrl: url,
            applyUrl: httpUrlOrNull(j.applyUrl) ?? url,
            raw: j,
          };
        }, log, `Ashby/${board.id}`)
      );
      })));
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// SmartRecruiters — list + detail per posting
// ---------------------------------------------------------------------------
const srPosting = z.object({
  id: z.string(),
  name: z.string().min(1),
  releasedDate: str,
  company: z.object({ name: str }).nullish(),
  location: z.object({ city: str, country: str, remote: z.boolean().nullish(), hybrid: z.boolean().nullish(), fullLocation: str }).partial().nullish(),
  typeOfEmployment: z.object({ label: str }).nullish(),
  experienceLevel: z.object({ label: str }).nullish(),
  industry: z.object({ label: str }).nullish(),
  postingUrl: str,
  applyUrl: str,
  jobAd: z
    .object({ sections: z.record(z.string(), z.object({ title: str, text: str }).nullish()).nullish() })
    .nullish(),
});

export const smartRecruiters: SourceAdapter = {
  key: "smartrecruiters",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(boardList(config, "companies"), BOARD_CONCURRENCY, async (company) => {
      out.push(...(await perBoard(`SmartRecruiters/${company.id}`, fail, log, async () => {
      const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company.id)}/postings`;
      const ids: string[] = [];
      // One detail request per posting, so large employers are capped.
      for (let offset = 0; offset < SR_MAX_PER_COMPANY; offset += 100) {
        const page = (await fetchJson(`${base}?limit=100&offset=${offset}`)) as { content?: { id?: string }[]; totalFound?: number };
        const content = Array.isArray(page?.content) ? page.content : [];
        ids.push(...content.map((c) => c.id).filter((id): id is string => typeof id === "string"));
        if (content.length < 100) break;
      }
      const details: unknown[] = [];
      for (const id of ids.slice(0, SR_MAX_PER_COMPANY)) details.push(await fetchJson(`${base}/${encodeURIComponent(id)}`));
      return (
        validListings(details, srPosting, (p: z.infer<typeof srPosting>) => {
          const url = httpUrlOrNull(p.postingUrl) ?? httpUrlOrNull(`https://jobs.smartrecruiters.com/${company.id}/${p.id}`);
          if (!url) return null;
          const sections = Object.values(p.jobAd?.sections ?? {}).filter(Boolean) as { title?: string | null; text?: string | null }[];
          return {
            externalId: `${company.id}:${p.id}`,
            externalUrl: url,
            title: p.name,
            organisationName: p.company?.name ?? company.name ?? company.id,
            descriptionHtml: sections.map((s) => `<h3>${s.title ?? ""}</h3>${s.text ?? ""}`).join("\n") || null,
            locationText: p.location?.fullLocation || [p.location?.city, p.location?.country?.toUpperCase()].filter(Boolean).join(", ") || null,
            remote: p.location?.remote ?? null,
            hybrid: p.location?.hybrid ?? null,
            countryHint: p.location?.country?.toUpperCase() ?? null,
            city: p.location?.city ?? null,
            employmentTypeText: p.typeOfEmployment?.label ?? null,
            seniorityText: p.experienceLevel?.label ?? null,
            industry: p.industry?.label ?? null,
            publishedAt: isoOrNull(p.releasedDate),
            originalUrl: url,
            applyUrl: httpUrlOrNull(p.applyUrl) ?? url,
            raw: p,
          };
        }, log, `SmartRecruiters/${company.id}`)
      );
      })));
    });
    return out;
  },
};

export const ADAPTERS: Record<string, SourceAdapter> = {
  remoteok: remoteOk,
  jobicy,
  remotive,
  arbeitnow,
  arbeitnow_uk: arbeitnowUk,
  reed,
  adzuna,
  jooble,
  greenhouse,
  lever,
  ashby,
  smartrecruiters: smartRecruiters,
  workable,
  himalayas,
  recruitee,
  personio,
  breezy,
  usajobs,
  jobtech,
  weworkremotely,
  reliefweb,
};

export type { FetchJson };

/** Names of required environment variables that are not set for a source. */
export function missingEnv(key: string): string[] {
  return (ADAPTERS[key]?.requiredEnv ?? []).filter((name) => !process.env[name]?.trim());
}
