import "server-only";
import { unstable_cache } from "next/cache";
import { extractPlace } from "@/lib/places";
import { REGIONS, REGION_KEYS, isRegion, mixByRegion, type RegionKey } from "@/lib/regions";
import { createAdminClient } from "@/lib/supabase/server";

export type PublicListing = {
  id: string;
  title: string;
  organisation_name: string | null;
  location_text: string | null;
  arrangement: string;
  published_at: string | null;
  discovered_at: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  excerpt: string | null;
  source_key: string | null;
  country: string | null;
  total_count: number;
};

export const PUBLIC_PAGE_SIZE = 20;
export const PUBLIC_MAX_PAGES = 5;

/** The regions visitors can narrow to without signing in (same chips as Discover). */
export const PLACES = REGIONS;
export type PlaceKey = RegionKey;

export function parsePublicSearch(sp: Record<string, string | string[] | undefined>) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q).trim().slice(0, 120);
  const w = one(sp.where).toLowerCase();
  const where = isRegion(w) ? w : null;
  const c = one(sp.country).toUpperCase();
  const country = /^[A-Z]{2}$/.test(c) ? c : null;
  const page = Math.min(PUBLIC_MAX_PAGES, Math.max(1, Number.parseInt(one(sp.page), 10) || 1));
  return { q, where, country, page };
}

/** Open, public jobs only: the search itself hides personal listings and anything not proven open. */
export async function searchPublicJobs(params: ReturnType<typeof parsePublicSearch>) {
  // The plain lists (no search words) are the same for everyone: keep them for 10 minutes.
  if (!params.q) return cachedPlaceList(params.where ?? "all", params.country ?? "", params.page);
  return runPublicSearch(params);
}

const cachedPlaceList = unstable_cache(
  (where: string, country: string, page: number) => runPublicSearch({ q: "", where: where === "all" ? null : (where as PlaceKey), country: country || null, page }),
  ["public-jobs-list"],
  { revalidate: 600 },
);

type Rpc = ReturnType<typeof createAdminClient>;

async function searchRows(admin: Rpc, args: Record<string, unknown>) {
  const { data, error } = await admin.rpc("search_opportunities", {
    p_sort: "newest",
    p_offset: 0,
    ...args,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as PublicListing[];
}

/**
 * The plain "All" list. Taking the newest 100 jobs overall lets one busy site
 * fill the page (e.g. thousands of new Swedish jobs in a day), so each part of
 * the world is fetched on its own and the slices are dealt out in turn.
 */
async function mixedWorldList(page: number) {
  const admin = createAdminClient();
  const per = Math.ceil((PUBLIC_PAGE_SIZE * PUBLIC_MAX_PAGES) / 6);
  const [everything, ...slices] = await Promise.all([
    searchRows(admin, { p_limit: 1 }),
    ...REGION_KEYS.map((k) =>
      searchRows(admin, {
        p_limit: per,
        p_arrangements: k === "remote" ? ["remote"] : null,
        p_countries: REGIONS[k].countries ? [...REGIONS[k].countries!] : null,
      }).catch(() => [] as PublicListing[]),
    ),
  ]);
  const seen = new Set<string>();
  const unique = slices.flat().filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
  const ordered = mixByRegion(mixSources(unique)).slice(0, PUBLIC_PAGE_SIZE * PUBLIC_MAX_PAGES);
  const start = (page - 1) * PUBLIC_PAGE_SIZE;
  return { rows: ordered.slice(start, start + PUBLIC_PAGE_SIZE), total: everything[0]?.total_count ?? unique.length, shown: ordered.length };
}

async function runPublicSearch({ q, where, country, page }: ReturnType<typeof parsePublicSearch>) {
  if (!q && !where && !country) return mixedWorldList(page);
  const place = where ? PLACES[where] : null;
  // A town or city in the search ("nurse Lagos") filters to jobs located there.
  const typed = extractPlace(q);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("search_opportunities", {
    p_query: typed.rest || null,
    p_place: typed.place,
    p_arrangements: where === "remote" ? ["remote"] : null,
    p_countries: country ? [country] : place?.countries ? [...place.countries] : typed.country ? [typed.country] : null,
    p_sort: typed.rest ? "relevance" : "newest",
    p_limit: PUBLIC_PAGE_SIZE * PUBLIC_MAX_PAGES,
    p_offset: 0,
  });
  if (error) throw new Error(error.message);
  const all = (data ?? []) as PublicListing[];
  // A typed search keeps its best-first order. The plain list is mixed by part
  // of the world (and by source), so every region shows up near the top.
  const ordered = q ? all : mixByRegion(mixSources(all));
  const start = (page - 1) * PUBLIC_PAGE_SIZE;
  return { rows: ordered.slice(start, start + PUBLIC_PAGE_SIZE), total: all[0]?.total_count ?? 0, shown: all.length };
}

/** Takes one job from each source in turn, and never the same company twice in a row. */
export function mixSources<T extends { source_key: string | null; organisation_name: string | null }>(rows: T[]): T[] {
  const queues = new Map<string, T[]>();
  for (const r of rows) {
    const k = r.source_key ?? "";
    const q = queues.get(k);
    if (q) q.push(r);
    else queues.set(k, [r]);
  }
  const out: T[] = [];
  const lists = [...queues.values()];
  while (out.length < rows.length) {
    for (const list of lists) {
      if (!list.length) continue;
      const last = out[out.length - 1]?.organisation_name;
      const i = list.findIndex((r) => !r.organisation_name || r.organisation_name !== last);
      out.push(...list.splice(i === -1 ? 0 : i, 1));
    }
  }
  return out;
}
