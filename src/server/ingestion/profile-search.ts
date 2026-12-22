import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rolesFromHeadline } from "@/lib/matching";
import { checkOne } from "@/server/liveness/run";
import { ADAPTERS, missingEnv } from "./adapters";
import { createFetchJson } from "./http";
import { toIngestItem } from "./transform";
import type { FetchJson, IngestItem } from "./types";

/** Job search APIs that take search words: asked directly for people's own roles. */
export const SEARCH_SOURCES = ["reed", "adzuna", "jooble", "himalayas", "usajobs"];
const ADZUNA_COUNTRIES = new Set(["gb", "us", "ca", "au", "de", "fr", "nl", "in", "sg", "za", "nz", "pl", "it", "es", "br", "mx", "at", "be", "ch"]);

function countryName(code: string | null): string | null {
  if (!code || code.length !== 2) return code;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Search words for a person: their roles, as written ("front end developer"). */
export function rolesFor(profile: { preferred_titles?: string[] | null; headline?: string | null }): string[] {
  const all = [...(profile.preferred_titles ?? []), ...rolesFromHeadline(profile.headline)];
  const seen = new Set<string>();
  return all
    .map((r) => r.replace(/\s+/g, " ").trim())
    .filter((r) => r.length >= 3 && !seen.has(r.toLowerCase()) && seen.add(r.toLowerCase()))
    .slice(0, 5);
}

/**
 * Asks each connected search API for these roles, saves what comes back, then
 * opens the new listings' pages so the open ones can show straight away
 * (Worksphere only shows jobs confirmed open).
 */
export async function searchJobsForRoles(
  db: SupabaseClient,
  roles: string[],
  opts: { country?: string | null; fetchJson?: FetchJson; checkLimit?: number; log?: (m: string) => void } = {},
) {
  const log = opts.log ?? ((m: string) => console.log(`[profile search] ${m}`));
  const fetchJson = opts.fetchJson ?? createFetchJson();
  const started = new Date(Date.now() - 1000).toISOString();
  const cc = (opts.country ?? "").toLowerCase();
  const { data: sources } = await db.from("opportunity_sources").select("id, key, status, config").in("key", SEARCH_SOURCES);
  const counts = { sources: 0, fetched: 0, created: 0, checked: 0, open: 0 };

  await Promise.all(
    (sources ?? []).map(async (src) => {
      const adapter = ADAPTERS[src.key as string];
      if (!adapter || src.status !== "active" || missingEnv(src.key as string).length) return;
      counts.sources++;
      const config: Record<string, unknown> = { ...((src.config as Record<string, unknown>) ?? {}), queries: roles, searchOnly: true };
      if (src.key === "adzuna") config.locations = [ADZUNA_COUNTRIES.has(cc) ? cc : "gb"];
      if (src.key === "jooble") config.locations = [...new Set([countryName(opts.country ?? null) ?? "United Kingdom", "Remote"])];
      try {
        const listings = await adapter.fetchListings(config, fetchJson, log, log);
        counts.fetched += listings.length;
        const seen = new Set<string>();
        const items = listings
          .map(toIngestItem)
          .filter((i): i is IngestItem => Boolean(i) && !seen.has(i!.external_id) && Boolean(seen.add(i!.external_id)));
        for (let i = 0; i < items.length; i += 100) {
          const { data, error } = await db.rpc("ingest_batch", { p_source: src.id, p_items: items.slice(i, i + 100) });
          if (error) log(`${src.key}: ${error.message}`);
          else counts.created += Number((data as { created?: number })?.created ?? 0);
        }
      } catch (e) {
        log(`${src.key}: ${(e as Error).message}`);
      }
    }),
  );

  // Check the listings this search found (new or seen again) that have no
  // recent proof of being open.
  const { data: found } = await db
    .from("opportunity_source_records")
    .select("opportunity_id")
    .in("source_id", (sources ?? []).map((s) => s.id))
    .gte("last_seen_at", started)
    .limit(2000);
  const ids = [...new Set((found ?? []).map((r) => r.opportunity_id as string))];
  const fresh: { id: string; apply_url: string | null; original_url: string | null }[] = [];
  const stale = new Date(Date.now() - 44 * 3_600_000).toISOString();
  for (let i = 0; i < ids.length && fresh.length < (opts.checkLimit ?? 40); i += 200) {
    const { data } = await db
      .from("opportunities")
      .select("id, apply_url, original_url")
      .in("id", ids.slice(i, i + 200))
      .eq("status", "active")
      .is("submitted_by", null)
      .or(`liveness_checked_at.is.null,liveness_checked_at.lt.${stale}`);
    fresh.push(...((data ?? []) as typeof fresh));
  }
  fresh.splice(opts.checkLimit ?? 40);
  const queue = [...(fresh ?? [])];
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        const l = await checkOne(db, row, 6000).catch(() => null);
        counts.checked++;
        if (l?.result === "open") counts.open++;
      }
    }),
  );
  log(`roles ${JSON.stringify(roles)}: ${JSON.stringify(counts)}`);
  return counts;
}

/** Fresh search for one person, at most every 3 hours. */
export async function refreshJobsForUser(db: SupabaseClient, userId: string, { force = false } = {}) {
  const { data: p } = await db.from("candidate_profiles").select("preferred_titles, headline, country, last_job_search_at").eq("user_id", userId).maybeSingle();
  if (!p) return null;
  if (!force && p.last_job_search_at && Date.now() - new Date(p.last_job_search_at as string).getTime() < 3 * 3_600_000) return null;
  const roles = rolesFor(p);
  if (!roles.length) return null;
  await db.from("candidate_profiles").update({ last_job_search_at: new Date().toISOString() }).eq("user_id", userId);
  return searchJobsForRoles(db, roles, { country: p.country as string | null, checkLimit: 30 });
}

/** Daily: one search covering the roles everyone is after (most common first). */
export async function refreshJobsForEveryone(db: SupabaseClient, maxRoles = 30) {
  const { data } = await db.from("candidate_profiles").select("preferred_titles, headline").limit(5000);
  const tally = new Map<string, { role: string; n: number }>();
  for (const p of data ?? []) for (const r of rolesFor(p)) {
    const k = r.toLowerCase();
    tally.set(k, { role: r, n: (tally.get(k)?.n ?? 0) + 1 });
  }
  const roles = [...tally.values()].sort((a, b) => b.n - a.n).slice(0, maxRoles).map((x) => x.role);
  if (!roles.length) return { roles: 0 };
  const result = await searchJobsForRoles(db, roles, { checkLimit: 400 });
  return { roles: roles.length, ...result };
}

/**
 * A Discover search that found few jobs: ask the job sites for it now (in the
 * background), at most once every 6 hours per search. True if one started.
 */
export async function searchSitesForQuery(db: SupabaseClient, raw: string): Promise<boolean> {
  const query = raw.replace(/["()]/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);
  if (query.length < 3) return false;
  const since = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const { data: recent } = await db.from("query_searches").select("searched_at").eq("query", query).gte("searched_at", since).maybeSingle();
  if (recent) return false;
  await db.from("query_searches").upsert({ query, searched_at: new Date().toISOString(), found: null });
  const r = await searchJobsForRoles(db, [query], { checkLimit: 30 });
  await db.from("query_searches").update({ found: r.open }).eq("query", query);
  return true;
}

/** True while a search for this was sent in the last few minutes (so Discover can say it's looking). */
export async function querySearchRunning(db: SupabaseClient, raw: string): Promise<boolean> {
  const query = raw.replace(/["()]/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);
  const { data } = await db.from("query_searches").select("searched_at, found").eq("query", query).maybeSingle();
  return Boolean(data && data.found === null && Date.now() - new Date(data.searched_at as string).getTime() < 4 * 60_000);
}
