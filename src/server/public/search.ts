import "server-only";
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
  total_count: number;
};

export const PUBLIC_PAGE_SIZE = 20;
export const PUBLIC_MAX_PAGES = 5;

/** The places visitors can narrow to without signing in. */
export const PLACES = {
  ng: { label: "Nigeria", countries: ["NG"], remote: false },
  africa: { label: "Africa", countries: ["NG", "GH", "KE", "ZA", "EG", "RW", "UG", "TZ", "ET", "MA"], remote: false },
  uk: { label: "UK", countries: ["GB"], remote: false },
  remote: { label: "Remote", countries: null, remote: true },
} as const;
export type PlaceKey = keyof typeof PLACES;

export function parsePublicSearch(sp: Record<string, string | string[] | undefined>) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q).trim().slice(0, 120);
  const w = one(sp.where).toLowerCase();
  const where = (w in PLACES ? w : null) as PlaceKey | null;
  const page = Math.min(PUBLIC_MAX_PAGES, Math.max(1, Number.parseInt(one(sp.page), 10) || 1));
  return { q, where, page };
}

/** Open, public jobs only: the search itself hides personal listings and anything not proven open. */
export async function searchPublicJobs({ q, where, page }: ReturnType<typeof parsePublicSearch>) {
  const place = where ? PLACES[where] : null;
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("search_opportunities", {
    p_query: q || null,
    p_arrangements: place?.remote ? ["remote"] : null,
    p_countries: place?.countries ? [...place.countries] : null,
    p_sort: q ? "relevance" : "newest",
    p_limit: PUBLIC_PAGE_SIZE,
    p_offset: (page - 1) * PUBLIC_PAGE_SIZE,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as PublicListing[];
  return { rows, total: rows[0]?.total_count ?? 0 };
}
