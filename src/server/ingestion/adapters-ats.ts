import { z } from "zod";
import { eachLimit } from "./concurrency";
import { httpUrlOrNull, isoOrNull, periodFromText, positiveOrNull } from "./normalise";
import type { ParsedListing, SourceAdapter } from "./types";

/**
 * More company job boards (Recruitee, Personio, Breezy HR) and USAJOBS.
 * Each company board lists only that employer's open jobs, so being in
 * today's feed is the proof it's open. Companies are found automatically
 * from links in other listings (see discover-boards.ts).
 */

const str = z.string().nullish();
const slugOk = (s: string) => /^[a-z0-9][a-z0-9-]{0,62}$/i.test(s);

function companies(config: Record<string, unknown>): { id: string; name?: string }[] {
  const raw = Array.isArray(config.companies) ? config.companies : [];
  return raw
    .map((c) => (typeof c === "string" ? { id: c } : (c as { id?: string; name?: string })))
    .filter((c): c is { id: string; name?: string } => typeof c?.id === "string" && slugOk(c.id));
}

// ---------------------------------------------------------------------------
// Recruitee — https://{company}.recruitee.com/api/offers/
// (Recruitee plans to require a per-company token from February 2027; boards
// that start refusing are reported in the sync log and skipped.)
// ---------------------------------------------------------------------------
const recruiteeOffer = z.object({
  id: z.union([z.number(), z.string()]),
  title: z.string().min(1),
  description: str,
  requirements: str,
  location: str,
  city: str,
  country: str,
  country_code: str,
  remote: z.boolean().nullish(),
  hybrid: z.boolean().nullish(),
  careers_url: str,
  careers_apply_url: str,
  published_at: str,
  created_at: str,
  company_name: str,
  employment_type_code: str,
  department: str,
  status: str,
  salary: z.object({ min: z.union([z.number(), z.string()]).nullish(), max: z.union([z.number(), z.string()]).nullish(), currency: str, period: str }).partial().nullish(),
});

export const recruitee: SourceAdapter = {
  key: "recruitee",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(companies(config), 8, async (c) => {
      try {
        const data = (await fetchJson(`https://${c.id}.recruitee.com/api/offers/`)) as { offers?: unknown[] };
        for (const item of (data?.offers ?? []).slice(0, 500)) {
          const p = recruiteeOffer.safeParse(item);
          if (!p.success) continue;
          const j = p.data;
          if (j.status && j.status !== "published") continue;
          const url = httpUrlOrNull(j.careers_url);
          if (!url) continue;
          out.push({
            externalId: `${c.id}:${j.id}`,
            externalUrl: url,
            title: j.title,
            organisationName: j.company_name ?? c.name ?? c.id,
            descriptionHtml: [j.description, j.requirements].filter(Boolean).join("\n") || null,
            locationText: j.location ?? ([j.city, j.country].filter(Boolean).join(", ") || null),
            remote: j.remote ?? null,
            hybrid: j.hybrid ?? null,
            city: j.city ?? null,
            countryHint: j.country_code ?? null,
            employmentTypeText: j.employment_type_code ?? null,
            industry: j.department ?? null,
            salary: j.salary && (j.salary.min || j.salary.max) ? { min: positiveOrNull(Number(j.salary.min)), max: positiveOrNull(Number(j.salary.max)), currency: j.salary.currency ?? null, period: periodFromText(j.salary.period ?? "") } : null,
            publishedAt: isoOrNull(j.published_at) ?? isoOrNull(j.created_at),
            originalUrl: url,
            applyUrl: httpUrlOrNull(j.careers_apply_url) ?? url,
            raw: j,
          });
        }
      } catch (e) {
        (fail ?? log)(`Recruitee/${c.id}: ${(e as Error).message}`, c.id);
      }
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// Personio — https://{company}.jobs.personio.de/xml?language=en (public XML)
// ---------------------------------------------------------------------------
const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]!) : null;
};

/** Reads Personio's XML one <position> at a time (no XML library needed). */
export function parsePersonio(xml: string, company: string): ParsedListing[] {
  const out: ParsedListing[] = [];
  for (const m of xml.matchAll(/<position>([\s\S]*?)<\/position>/g)) {
    const p = m[1]!;
    const id = tag(p, "id");
    const title = tag(p, "name");
    if (!id || !/^\d+$/.test(id) || !title) continue;
    const sections = [...p.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map((d) => {
      const h = tag(d[1]!, "name");
      const v = tag(d[1]!, "value");
      return v ? `${h ? `<h3>${h}</h3>` : ""}${v}` : "";
    });
    const office = tag(p, "office");
    const schedule = tag(p, "schedule");
    const url = `https://${company}.jobs.personio.de/job/${id}`;
    out.push({
      externalId: `${company}:${id}`,
      externalUrl: url,
      title,
      organisationName: tag(p, "subcompany") ?? company,
      descriptionHtml: sections.filter(Boolean).join("\n") || null,
      locationText: office,
      remote: office ? /remote|home ?office/i.test(office) : null,
      city: office && !/remote/i.test(office) ? office : null,
      employmentTypeText: [tag(p, "employmentType"), schedule].filter(Boolean).join(" ") || null,
      seniorityText: tag(p, "seniority"),
      industry: tag(p, "department"),
      publishedAt: isoOrNull(tag(p, "createdAt")),
      originalUrl: url,
      applyUrl: `${url}?language=en`,
      raw: { id, title, office },
    });
  }
  return out;
}

export const personio: SourceAdapter = {
  key: "personio",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(companies(config), 8, async (c) => {
      try {
        const xml = (await fetchJson(`https://${c.id}.jobs.personio.de/xml?language=en`, { text: true })) as string;
        if (typeof xml !== "string" || !xml.includes("<workzag-jobs")) throw new Error("not a Personio job feed");
        out.push(...parsePersonio(xml, c.id).slice(0, 500));
      } catch (e) {
        (fail ?? log)(`Personio/${c.id}: ${(e as Error).message}`, c.id);
      }
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// Breezy HR — https://{company}.breezy.hr/json
// ---------------------------------------------------------------------------
const breezyJob = z.object({
  id: z.string().min(1),
  friendly_id: str,
  name: z.string().min(1),
  url: str,
  published_date: str,
  type: z.object({ name: str }).partial().nullish(),
  location: z
    .object({ name: str, city: str, state: z.union([z.string(), z.object({ name: str }).partial()]).nullish(), country: z.union([z.string(), z.object({ name: str, id: str }).partial()]).nullish(), is_remote: z.boolean().nullish() })
    .partial()
    .nullish(),
  department: str,
  salary: str,
  company: z.object({ name: str }).partial().nullish(),
  description: str,
});

export const breezy: SourceAdapter = {
  key: "breezy",
  completeFeed: true,
  maxAgeDays: 0,
  async fetchListings(config, fetchJson, log, fail) {
    const out: ParsedListing[] = [];
    await eachLimit(companies(config), 8, async (c) => {
      try {
        const data = await fetchJson(`https://${c.id}.breezy.hr/json`);
        for (const item of (Array.isArray(data) ? data : []).slice(0, 500)) {
          const p = breezyJob.safeParse(item);
          if (!p.success) continue;
          const j = p.data;
          const url = httpUrlOrNull(j.url) ?? httpUrlOrNull(`https://${c.id}.breezy.hr/p/${j.friendly_id ?? j.id}`);
          if (!url) continue;
          const country = typeof j.location?.country === "string" ? j.location.country : (j.location?.country?.name ?? null);
          const countryCode = typeof j.location?.country === "object" ? (j.location.country?.id ?? null) : null;
          out.push({
            externalId: `${c.id}:${j.id}`,
            externalUrl: url,
            title: j.name,
            organisationName: j.company?.name ?? c.name ?? c.id,
            descriptionHtml: j.description ?? null,
            locationText: j.location?.name ?? ([j.location?.city, country].filter(Boolean).join(", ") || null),
            remote: j.location?.is_remote ?? null,
            city: j.location?.city ?? null,
            countryHint: countryCode && countryCode.length === 2 ? countryCode.toUpperCase() : null,
            employmentTypeText: j.type?.name ?? null,
            industry: j.department ?? null,
            publishedAt: isoOrNull(j.published_date),
            originalUrl: url,
            applyUrl: url,
            raw: j,
          });
        }
      } catch (e) {
        (fail ?? log)(`Breezy/${c.id}: ${(e as Error).message}`, c.id);
      }
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// USAJOBS — https://data.usajobs.gov/api/search (free key + your email)
// Only open announcements are listed; the closing date comes with each one.
// ---------------------------------------------------------------------------
const usaItem = z.object({
  MatchedObjectId: z.union([z.string(), z.number()]),
  MatchedObjectDescriptor: z.object({
    PositionTitle: z.string().min(1),
    PositionURI: z.string(),
    ApplyURI: z.array(z.string()).nullish(),
    PositionLocationDisplay: str,
    PositionLocation: z.array(z.object({ CityName: str, CountryCode: str }).partial()).nullish(),
    OrganizationName: str,
    DepartmentName: str,
    PositionRemuneration: z.array(z.object({ MinimumRange: z.union([z.string(), z.number()]).nullish(), MaximumRange: z.union([z.string(), z.number()]).nullish(), RateIntervalCode: str }).partial()).nullish(),
    PublicationStartDate: str,
    ApplicationCloseDate: str,
    PositionSchedule: z.array(z.object({ Name: str }).partial()).nullish(),
    QualificationSummary: str,
    UserArea: z.object({ Details: z.object({ JobSummary: str, MajorDuties: z.array(z.string()).nullish(), RemoteIndicator: z.boolean().nullish() }).partial().nullish() }).partial().nullish(),
  }),
});
const USA_PERIOD: Record<string, "hour" | "day" | "week" | "month" | "year"> = { PA: "year", PH: "hour", PD: "day", PW: "week", PM: "month", "Per Year": "year", "Per Hour": "hour" };

export const usajobs: SourceAdapter = {
  key: "usajobs",
  completeFeed: false,
  maxAgeDays: 3,
  requiredEnv: ["USAJOBS_API_KEY", "USAJOBS_EMAIL"],
  async fetchListings(config, fetchJson, log, fail) {
    const headers = { "Authorization-Key": process.env.USAJOBS_API_KEY!.trim(), "User-Agent": process.env.USAJOBS_EMAIL!.trim(), Host: "data.usajobs.gov" };
    const keywords = Array.isArray(config.queries) && config.queries.length ? (config.queries as string[]).slice(0, 10) : [null];
    const out: ParsedListing[] = [];
    for (const kw of keywords) {
      const pages = kw ? 1 : 6; // the newest 3,000 open jobs, or one page per search word
      for (let page = 1; page <= pages; page++) {
        try {
          const url = new URL("https://data.usajobs.gov/api/search");
          url.searchParams.set("ResultsPerPage", "500");
          // Only jobs anyone can apply for, not ones limited to current government staff.
          url.searchParams.set("WhoMayApply", "Public");
          url.searchParams.set("Page", String(page));
          url.searchParams.set("SortField", "OpenDate");
          url.searchParams.set("SortDirection", "Desc");
          if (kw) url.searchParams.set("Keyword", kw);
          const data = (await fetchJson(url.toString(), { headers })) as { SearchResult?: { SearchResultItems?: unknown[] } };
          const items = data?.SearchResult?.SearchResultItems ?? [];
          for (const item of items) {
            const p = usaItem.safeParse(item);
            if (!p.success) continue;
            const d = p.data.MatchedObjectDescriptor;
            const link = httpUrlOrNull(d.PositionURI);
            if (!link) continue;
            const pay = d.PositionRemuneration?.[0];
            const loc = d.PositionLocation?.[0];
            const summary = [d.UserArea?.Details?.JobSummary, ...(d.UserArea?.Details?.MajorDuties ?? []), d.QualificationSummary].filter(Boolean).join("\n\n");
            out.push({
              externalId: String(p.data.MatchedObjectId),
              externalUrl: link,
              title: d.PositionTitle,
              organisationName: d.OrganizationName ?? d.DepartmentName ?? "US Government",
              descriptionHtml: summary || null,
              locationText: d.PositionLocationDisplay ?? null,
              remote: d.UserArea?.Details?.RemoteIndicator ?? null,
              city: loc?.CityName?.split(",")[0]?.trim() ?? null,
              countryHint: "US",
              employmentTypeText: d.PositionSchedule?.[0]?.Name ?? null,
              industry: d.DepartmentName ?? null,
              salary: pay && (pay.MinimumRange || pay.MaximumRange) ? { min: positiveOrNull(Number(pay.MinimumRange)), max: positiveOrNull(Number(pay.MaximumRange)), currency: "USD", period: USA_PERIOD[pay.RateIntervalCode ?? ""] ?? null } : null,
              publishedAt: isoOrNull(d.PublicationStartDate),
              expiresAt: isoOrNull(d.ApplicationCloseDate),
              originalUrl: link,
              applyUrl: httpUrlOrNull(d.ApplyURI?.[0]) ?? link,
              raw: { id: p.data.MatchedObjectId, title: d.PositionTitle },
            });
          }
          if (items.length < 500) break;
        } catch (e) {
          (fail ?? log)(`USAJOBS: ${(e as Error).message}`);
          break;
        }
      }
    }
    return out;
  },
};
