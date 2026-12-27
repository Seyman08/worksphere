import { z } from "zod";
import { himalayasCountry, himalayasPlace } from "./adapters-more";
import { detectCountry, httpUrlOrNull, isoOrNull } from "./normalise";
import type { ParsedListing, SourceAdapter } from "./types";

// ---------------------------------------------------------------------------
// Sweden — Arbetsförmedlingen (Swedish Public Employment Service), JobTech
// JobSearch API. Open data under CC0, no key: https://jobsearch.api.jobtechdev.se
// ---------------------------------------------------------------------------
const label = z.object({ label: z.string().nullish() }).passthrough().nullish();
const jobtechHit = z
  .object({
    id: z.union([z.string(), z.number()]),
    headline: z.string().min(1),
    webpage_url: z.string().nullish(),
    publication_date: z.string().nullish(),
    application_deadline: z.string().nullish(),
    removed: z.boolean().nullish(),
    description: z.object({ text: z.string().nullish(), text_formatted: z.string().nullish() }).passthrough().nullish(),
    employer: z.object({ name: z.string().nullish(), workplace: z.string().nullish() }).passthrough().nullish(),
    application_details: z.object({ url: z.string().nullish() }).passthrough().nullish(),
    workplace_address: z.object({ municipality: z.string().nullish(), region: z.string().nullish(), country: z.string().nullish() }).passthrough().nullish(),
    employment_type: label,
    working_hours_type: label,
    workplace_model: label,
    occupation_field: label,
    salary_description: z.string().nullish(),
  })
  .passthrough();

export const jobtech: SourceAdapter = {
  key: "jobtech",
  completeFeed: false,
  maxAgeDays: 3,
  async fetchListings(config, fetchJson, log, fail) {
    const pages = Math.min(20, Math.max(1, Number(config.pages ?? 15)));
    const queries = Array.isArray(config.queries) && config.queries.length ? (config.queries as string[]).slice(0, 10) : [null];
    const out: ParsedListing[] = [];
    for (const q of queries) {
      for (let page = 0; page < (q ? 1 : pages); page++) {
        try {
          const url = new URL("https://jobsearch.api.jobtechdev.se/search");
          url.searchParams.set("limit", "100");
          url.searchParams.set("offset", String(page * 100));
          url.searchParams.set("sort", "pubdate-desc");
          if (q) url.searchParams.set("q", q);
          const data = (await fetchJson(url.toString(), { headers: { accept: "application/json" } })) as { hits?: unknown[] };
          const hits = data?.hits ?? [];
          for (const h of hits) {
            const p = jobtechHit.safeParse(h);
            if (!p.success || p.data.removed) continue;
            const d = p.data;
            const page = httpUrlOrNull(d.webpage_url) ?? `https://arbetsformedlingen.se/platsbanken/annonser/${d.id}`;
            const where = d.workplace_address;
            const model = (d.workplace_model?.label ?? "").toLowerCase();
            out.push({
              externalId: String(d.id),
              externalUrl: page,
              title: d.headline,
              organisationName: d.employer?.name ?? d.employer?.workplace ?? null,
              descriptionHtml: d.description?.text_formatted ?? d.description?.text ?? null,
              locationText: [where?.municipality, where?.region].filter(Boolean).join(", ") || "Sweden",
              remote: /distans|remote/.test(model) ? true : null,
              hybrid: /hybrid/.test(model) ? true : null,
              city: where?.municipality ?? null,
              countryHint: "SE",
              employmentTypeText: [d.employment_type?.label, d.working_hours_type?.label].filter(Boolean).join(", ") || null,
              industry: d.occupation_field?.label ?? null,
              publishedAt: isoOrNull(d.publication_date),
              expiresAt: isoOrNull(d.application_deadline),
              originalUrl: page,
              applyUrl: httpUrlOrNull(d.application_details?.url) ?? page,
              raw: {},
            });
          }
          if (hits.length < 100) break;
        } catch (e) {
          (fail ?? log)(`JobTech (Sweden): ${(e as Error).message}`);
          break;
        }
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// We Work Remotely — public RSS feed. Anyone may use it if links go back to
// We Work Remotely: https://weworkremotely.com/remote-job-rss-feed
// ---------------------------------------------------------------------------
const tag = (item: string, name: string) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item);
  return m ? decodeXml(m[1]!.replace(/^<!\[CDATA\[|\]\]>$/g, "").trim()) : null;
};
function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** "🇳🇬 Nigeria, 🇰🇪 Kenya" → ["Nigeria", "Kenya"] */
export function wwrCountries(text: string | null): string[] {
  if (!text) return [];
  return text
    .split(",")
    .map((c) => c.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "").replace(/\(.*?\)/g, "").trim())
    .filter(Boolean);
}

export function parseWwrRss(xml: string): ParsedListing[] {
  const out: ParsedListing[] = [];
  for (const item of xml.split("<item>").slice(1)) {
    const full = tag(item, "title");
    const link = httpUrlOrNull(tag(item, "link")?.split("?")[0]) ?? httpUrlOrNull(tag(item, "guid"));
    if (!full || !link) continue;
    const i = full.indexOf(": ");
    const company = i > 0 ? full.slice(0, i) : null;
    const title = i > 0 ? full.slice(i + 2) : full;
    const countries = wwrCountries(tag(item, "country"));
    const region = tag(item, "region");
    out.push({
      externalId: link.replace(/^https:\/\/weworkremotely\.com\/remote-jobs\//, ""),
      externalUrl: link,
      title,
      organisationName: company,
      descriptionHtml: tag(item, "description"),
      locationText: countries.length ? himalayasPlace(countries) : region ? `Remote (${region})` : "Remote",
      remote: true,
      countryHint: himalayasCountry(countries),
      employmentTypeText: tag(item, "type"),
      industry: tag(item, "category"),
      tags: (tag(item, "skills") ?? "").split(/,\s*|\s+and\s+/).map((s) => s.replace(/^and\s+/, "").trim()).filter(Boolean).slice(0, 20),
      publishedAt: isoOrNull(tag(item, "pubDate")),
      expiresAt: isoOrNull(tag(item, "expires_at")),
      // Applications go through We Work Remotely, as its terms ask.
      originalUrl: link,
      applyUrl: link,
      raw: {},
    });
  }
  return out;
}

export const weworkremotely: SourceAdapter = {
  key: "weworkremotely",
  completeFeed: false,
  maxAgeDays: 3,
  async fetchListings(_config, fetchJson, log, fail) {
    try {
      const xml = (await fetchJson("https://weworkremotely.com/remote-jobs.rss", { text: true })) as string;
      return parseWwrRss(String(xml ?? ""));
    } catch (e) {
      (fail ?? log)(`We Work Remotely: ${(e as Error).message}`);
      return [];
    }
  },
};

// ---------------------------------------------------------------------------
// ReliefWeb (UN OCHA) — humanitarian and development jobs in every country,
// including all of Africa. Free; needs an approved appname:
// https://apidoc.reliefweb.int
// ---------------------------------------------------------------------------
const rwItem = z
  .object({
    id: z.union([z.string(), z.number()]),
    fields: z
      .object({
        title: z.string().min(1),
        body: z.string().nullish(),
        "body-html": z.string().nullish(),
        url: z.string().nullish(),
        url_alias: z.string().nullish(),
        how_to_apply: z.string().nullish(),
        source: z.array(z.object({ name: z.string().nullish(), shortname: z.string().nullish() }).passthrough()).nullish(),
        country: z.array(z.object({ name: z.string().nullish(), iso3: z.string().nullish() }).passthrough()).nullish(),
        city: z.array(z.object({ name: z.string().nullish() }).passthrough()).nullish(),
        type: z.array(z.object({ name: z.string().nullish() }).passthrough()).nullish(),
        career_categories: z.array(z.object({ name: z.string().nullish() }).passthrough()).nullish(),
        date: z.object({ created: z.string().nullish(), closing: z.string().nullish() }).passthrough().nullish(),
      })
      .passthrough(),
  })
  .passthrough();

export function parseReliefWeb(data: unknown): ParsedListing[] {
  const items = ((data as { data?: unknown[] })?.data ?? []) as unknown[];
  const out: ParsedListing[] = [];
  for (const raw of items) {
    const p = rwItem.safeParse(raw);
    if (!p.success) continue;
    const f = p.data.fields;
    const link = httpUrlOrNull(f.url_alias) ?? httpUrlOrNull(f.url) ?? `https://reliefweb.int/job/${p.data.id}`;
    const countries = (f.country ?? []).map((c) => c.name).filter((n): n is string => Boolean(n));
    const city = f.city?.[0]?.name ?? null;
    const closing = isoOrNull(f.date?.closing);
    out.push({
      externalId: String(p.data.id),
      externalUrl: link,
      title: f.title,
      organisationName: f.source?.[0]?.name ?? f.source?.[0]?.shortname ?? null,
      descriptionHtml: [f["body-html"] ?? f.body, f.how_to_apply ? `<h3>How to apply</h3>${f.how_to_apply}` : null].filter(Boolean).join("\n\n") || null,
      locationText: [city, countries.join(", ")].filter(Boolean).join(", ") || null,
      remote: /remote|home.?based/i.test(`${city ?? ""} ${f.title}`) ? true : null,
      city,
      countryHint: countries.length === 1 ? detectCountry(countries[0]!) : himalayasCountry(countries),
      employmentTypeText: f.type?.[0]?.name ?? null,
      industry: f.career_categories?.[0]?.name ?? null,
      publishedAt: isoOrNull(f.date?.created),
      expiresAt: closing,
      originalUrl: link,
      applyUrl: link,
      raw: {},
    });
  }
  return out;
}

export const reliefweb: SourceAdapter = {
  key: "reliefweb",
  completeFeed: false,
  maxAgeDays: 3,
  requiredEnv: ["RELIEFWEB_APPNAME"],
  async fetchListings(config, fetchJson, log, fail) {
    const appname = encodeURIComponent(process.env.RELIEFWEB_APPNAME!.trim());
    const pages = Math.min(5, Math.max(1, Number(config.pages ?? 3)));
    const today = new Date().toISOString().slice(0, 10);
    const out: ParsedListing[] = [];
    for (let page = 0; page < pages; page++) {
      try {
        const body = {
          limit: 1000,
          offset: page * 1000,
          profile: "full",
          sort: ["date.created:desc"],
          // Still open: published, and the closing date (if any) hasn't passed.
          filter: {
            operator: "AND",
            conditions: [
              { field: "status", value: "published" },
              { operator: "OR", conditions: [{ field: "date.closing", value: { from: `${today}T00:00:00+00:00` } }, { field: "date.closing", negate: true }] },
            ],
          },
        };
        const data = await fetchJson(`https://api.reliefweb.int/v2/jobs?appname=${appname}`, { method: "POST", body });
        const batch = parseReliefWeb(data);
        out.push(...batch);
        if (batch.length < 1000) break;
      } catch (e) {
        (fail ?? log)(`ReliefWeb: ${(e as Error).message}`);
        break;
      }
    }
    return out;
  },
};
