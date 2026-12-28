import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { LIVE_BOARD_SOURCES, checkOne } from "@/server/liveness/run";
import { MATCH_POOL, PAGE_SIZE, effectiveSort, likePattern, parseDiscoverParams, toSearchArgs, type DiscoverParams } from "@/lib/discovery-params";
import { cleanDescription } from "@/lib/text";
import { TOO_FAST, allow } from "@/server/rate-limit";
import { REGIONS, REGION_KEYS, mixByRegion } from "@/lib/regions";
import { skillKey } from "@/lib/skill-canonical";
import { isBestMatch, isRelevant, roleRank, roleSpellings, scoreMatch, titleTier, toMatchProfile, type MatchProfile, type MatchResult } from "@/lib/matching";

export type SearchRow = {
  id: string;
  title: string;
  category: string;
  organisation_name: string | null;
  country: string | null;
  city: string | null;
  location_text: string | null;
  arrangement: string;
  original_url: string | null;
  apply_url: string | null;
  published_at: string | null;
  discovered_at: string;
  deadline_at: string | null;
  status: string;
  is_user_submitted: boolean;
  source_key: string | null;
  source_name: string | null;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  seniority: string | null;
  experience_years_min: number | null;
  sponsorship_available: boolean | null;
  budget_min: number | null;
  budget_max: number | null;
  hourly_min: number | null;
  hourly_max: number | null;
  freelance_currency: string | null;
  payment_model: string | null;
  excerpt: string;
  liveness_result?: string | null;
  liveness_checked_at?: string | null;
  skills: string[];
  total_count: number;
};

export type ScoredRow = SearchRow & {
  match: MatchResult;
  saved: boolean;
  /** Every box ticks: skills (80%+), role, way of working and location. Otherwise it's a close match. */
  best?: boolean;
};

export async function loadMatchProfile(userId: string, client?: SupabaseClient): Promise<MatchProfile> {
  // Scheduled jobs pass the server's own connection (there's no signed-in session).
  const supabase = client ?? (await createClient());
  const [{ data: profile }, { data: skills }] = await Promise.all([
    supabase.from("candidate_profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("profile_skills").select("skills(name)").eq("user_id", userId),
  ]);
  const names = (skills ?? [])
    .map((s) => {
      const k = s.skills as { name: string } | { name: string }[] | null;
      return Array.isArray(k) ? k[0]?.name : k?.name;
    })
    .filter((n): n is string => Boolean(n));
  return toMatchProfile(profile as Record<string, unknown> | null, names);
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function normaliseRow(r: Record<string, unknown>): SearchRow {
  return {
    ...(r as SearchRow),
    salary_min: num(r.salary_min),
    salary_max: num(r.salary_max),
    experience_years_min: num(r.experience_years_min),
    budget_min: num(r.budget_min),
    budget_max: num(r.budget_max),
    hourly_min: num(r.hourly_min),
    hourly_max: num(r.hourly_max),
    total_count: Number(r.total_count ?? 0),
    skills: Array.isArray(r.skills) ? (r.skills as string[]) : [],
    // Older imports kept some HTML; never show it as code on a card.
    excerpt: (cleanDescription(String(r.excerpt ?? "")) ?? "").replace(/<[^>]*$/, "").trim(),
  };
}

type SearchArgs = ReturnType<typeof toSearchArgs>;

/**
 * A pool of newest jobs taken part of the world by part of the world, then
 * dealt out in turn. The newest N overall can all come from one busy site
 * (thousands of Swedish jobs in a day), which would leave nothing else to
 * score. Only used when the search has no country or region of its own.
 */
async function worldPool(supabase: Awaited<ReturnType<typeof createClient>>, args: SearchArgs, perRegion: number) {
  const results = await Promise.all(
    REGION_KEYS.map((k) =>
      supabase.rpc("search_opportunities", {
        ...args,
        p_arrangements: k === "remote" ? [...new Set([...(args.p_arrangements ?? []), "remote"])] : args.p_arrangements,
        p_countries: REGIONS[k].countries ? [...REGIONS[k].countries!] : null,
        p_sort: "newest",
        p_limit: perRegion,
        p_offset: 0,
      }),
    ),
  );
  const seen = new Set<string>();
  const rows = results
    .flatMap((r) => ((r.error ? [] : r.data) ?? []) as Record<string, unknown>[])
    .map(normaliseRow)
    .filter((r) => !seen.has(r.id) && seen.add(r.id));
  return mixByRegion(rows);
}

const noGeoFilter = (a: SearchArgs) => !a.p_countries && !a.p_place;

export async function searchOpportunities(userId: string, params: DiscoverParams) {
  const supabase = await createClient();
  // Typed searches are limited per person; browsing without words is light.
  if (params.q.trim() && !(await allow("search", userId))) throw new Error(TOO_FAST);
  const runSearch = () => supabase.rpc("search_opportunities", toSearchArgs(params));
  const [first, profile] = await Promise.all([runSearch(), loadMatchProfile(userId)]);
  let { data, error } = first;
  // One retry covers a cold database or a brief network blip.
  if (error) ({ data, error } = await runSearch());

  let degraded = false;
  let rows: SearchRow[];
  if (error) {
    console.error("[discover] search failed, showing newest listings instead:", error.message);
    rows = await newestListings(params.q);
    degraded = true;
  } else {
    rows = ((data ?? []) as Record<string, unknown>[]).map(normaliseRow);
  }
  const total = degraded ? rows.length : (rows[0]?.total_count ?? 0);
  // "Best match" with no place chosen: score jobs from every part of the world,
  // not just the newest 100 (which one busy site can fill).
  const args = toSearchArgs(params);
  if (!degraded && effectiveSort(params) === "match" && noGeoFilter(args) && !args.p_query) {
    const pool = await worldPool(supabase, args, Math.ceil(MATCH_POOL / 4)).catch(() => null);
    if (pool?.length) rows = pool;
  }
  let scored = rows.map((r) => ({ ...r, match: scoreMatch(profile, r), saved: false }));

  const byMatch = effectiveSort(params) === "match";
  if (byMatch) {
    // What they typed comes first ("WordPress Developer" in the title beats a
    // "Business Developer" that mentions WordPress), then the kind of work
    // they're after, then the match score.
    const q = params.q.trim();
    const tier = new Map(scored.map((r) => [r.id, q ? titleTier(q, r.title) : 0]));
    const rel = new Map(scored.map((r) => [r.id, isRelevant(profile, r.title)]));
    scored = scored
      .sort(
        (a, b) =>
          tier.get(b.id)! - tier.get(a.id)! ||
          Number(rel.get(b.id)) - Number(rel.get(a.id)) ||
          (b.match.score ?? -1) - (a.match.score ?? -1),
      )
      .slice((params.page - 1) * PAGE_SIZE, params.page * PAGE_SIZE);
  }

  if (scored.length) {
    const { data: saved } = await supabase
      .from("saved_opportunities")
      .select("opportunity_id")
      .eq("user_id", userId)
      .in("opportunity_id", scored.map((r) => r.id));
    const savedIds = new Set((saved ?? []).map((s) => s.opportunity_id as string));
    scored = scored.map((r) => ({ ...r, saved: savedIds.has(r.id) }));
  }

  return {
    rows: scored as ScoredRow[],
    total,
    /** Match sorting only ranks the newest MATCH_POOL results. */
    pageCount: Math.max(1, Math.ceil((byMatch ? Math.min(total, MATCH_POOL) : Math.min(total, 1000)) / PAGE_SIZE)),
    matchCapped: byMatch && total > MATCH_POOL,
    profileIsEmpty: profile.skills.length === 0 && profile.preferredTitles.length === 0,
    /** True when full search failed and these are just the newest listings. */
    degraded,
  };
}

/**
 * Backup when full search fails: a plain, light query for the newest public
 * listings (optionally with the keyword in the title), so Discover never shows
 * an error page. No filters, scores or counts.
 */
async function newestListings(q: string): Promise<SearchRow[]> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from("opportunities")
      .select("id, title, category, organisation_name, country, city, location_text, arrangement, original_url, apply_url, published_at, discovered_at, deadline_at, status, is_user_submitted")
      .eq("status", "active")
      .eq("is_user_submitted", false)
      .order("discovered_at", { ascending: false })
      .limit(PAGE_SIZE);
    if (q.trim()) query = query.ilike("title", likePattern(q));
    const { data, error } = await query;
    if (error) {
      console.error("[discover] backup listing failed:", error.message);
      return [];
    }
    return (data ?? []).map((r) =>
      normaliseRow({ ...r, source_key: null, source_name: null, excerpt: "", skills: [], total_count: (data ?? []).length }),
    );
  } catch (e) {
    console.error("[discover] backup listing failed:", e);
    return [];
  }
}

/**
 * The words to look for when finding someone's best matches: their target
 * roles (as phrases) and main skills. Quotes and symbols are removed so the
 * search can't be tricked; written as "a" or "b" or c for the database.
 */
export function profileSearchQuery(profile: Pick<MatchProfile, "preferredTitles" | "skills">): string | null {
  const clean = (t: string) => t.replace(/["'()<>:&|!\\-]/g, " ").replace(/\s+/g, " ").trim();
  const terms = [...profile.preferredTitles.slice(0, 6).flatMap(roleSpellings), ...profile.skills.slice(0, 8)]
    .map(clean)
    .filter((t) => t.length >= 2 && t.length <= 60);
  const unique = [...new Set(terms.map((t) => t.toLowerCase()))].slice(0, 30);
  if (!unique.length) return null;
  return unique.map((t) => (t.includes(" ") ? `"${t}"` : t)).join(" or ");
}

/**
 * Best matches across ALL open listings, strongest first: listings that
 * mention the person's target roles or skills (any age, still open), plus the
 * newest month, each scored against their whole profile.
 */
export async function bestMatches(userId: string, limit = 12, client?: SupabaseClient): Promise<{ rows: ScoredRow[]; profileIsEmpty: boolean; roles: string[]; skillGaps: string[] }> {
  const supabase = client ?? (await createClient());
  const profile = await loadMatchProfile(userId, client);
  const base = toSearchArgs(parseBestParams());
  const roles = profile.preferredTitles.slice(0, 5);
  const posted = (r: SearchRow) => new Date(r.published_at ?? r.discovered_at).getTime();
  const weekAgo = Date.now() - BEST_WITHIN_DAYS * 86_400_000;

  let pool: SearchRow[];
  if (roles.length) {
    // Jobs for the roles on your profile, posted in the last week: the same
    // search Discover runs for each role ("WordPress Developer", then "Web Developer").
    const searches = await Promise.all(
      roles.flatMap((role) =>
        roleSpellings(role)
          .slice(0, 2)
          .map((spelling) =>
            supabase.rpc("search_opportunities", {
              ...base,
              p_query: spelling.replace(/["'()<>:&|!\\-]/g, " "),
              p_sort: "newest",
              p_posted_within_days: BEST_WITHIN_DAYS,
              p_limit: 150,
              p_offset: 0,
            }),
          ),
      ),
    );
    for (const r of searches) if (r.error) console.error("[best matches] role search", r.error.message);
    const seen = new Set<string>();
    pool = searches
      .flatMap((r) => ((r.error ? [] : r.data) ?? []) as Record<string, unknown>[])
      .map(normaliseRow)
      // The role has to be in the title: a sales or backend job that mentions
      // WordPress in its text isn't a WordPress Developer job.
      .filter((r) => !seen.has(r.id) && seen.add(r.id) && roleRank(profile, r.title) < 100 && posted(r) >= weekAgo);
  } else {
    // No roles yet: jobs that mention their skills, plus the newest.
    const query = profileSearchQuery(profile);
    const [byProfile, recent] = await Promise.all([
      query ? supabase.rpc("search_opportunities", { ...base, p_query: query, p_sort: "relevance", p_limit: 200, p_offset: 0 }) : Promise.resolve({ data: [], error: null }),
      worldPool(supabase, { ...base, p_posted_within_days: 21 }, 30)
        .then((rows) => ({ data: rows as unknown as Record<string, unknown>[], error: null as { message: string } | null }))
        .catch((e: Error) => ({ data: [] as Record<string, unknown>[], error: { message: e.message } })),
    ]);
    if (byProfile.error) console.error("[best matches] profile search", byProfile.error.message);
    if (recent.error) console.error("[best matches] recent", recent.error.message);
    const seen = new Set<string>();
    pool = [...((byProfile.data ?? []) as Record<string, unknown>[]), ...((recent.data ?? []) as Record<string, unknown>[])]
      .map(normaliseRow)
      .filter((r) => !seen.has(r.id) && seen.add(r.id));
  }

  // Only the kind of work they're after: a job that just shares "developer"
  // or scores low on everything is never someone's best match.
  // A best match ticks every box (skills 80%+, role, way of working, location).
  // Every job for your roles shows (Home, Apply Pack), even if your profile
  // doesn't list the skills it asks for; only "best" ones get that label. Only a
  // job that rules itself out (wrong way of working, can't hire where you live) is left out.
  const ranked = pool
    .filter((r) => isRelevant(profile, r.title))
    .map((r) => {
      const match = scoreMatch(profile, { ...r, description: r.excerpt });
      return { ...r, match, saved: false, best: isBestMatch(match), rank: roleRank(profile, r.title) };
    })
    .filter((r) => r.best || !ruledOut(r.match))
    // Your first role first (WordPress Developer before Web Developer), whatever
    // the skills; within a role, best matches, then the highest score, then the newest.
    .sort((a, b) => a.rank - b.rank || Number(b.best) - Number(a.best) || (b.match.score ?? 0) - (a.match.score ?? 0) || posted(b) - posted(a));

  // Every job here already has fresh proof it's open (search requires it). Ones
  // not re-checked in 12 hours are checked again in the background, after the
  // page has loaded, so nobody waits on other websites; a job found closed
  // drops off on the next visit. (Company live boards are proof already.)
  const admin = createAdminClient();
  const stale = (r: SearchRow) =>
    !r.source_key || !LIVE_BOARD_SOURCES.includes(r.source_key)
      ? !r.liveness_checked_at || Date.now() - new Date(r.liveness_checked_at).getTime() > 12 * 3_600_000
      : false;
  const head = ranked.slice(0, limit);
  const recheck = head.filter((r) => r.source_key !== "worksphere" && !r.is_user_submitted && stale(r));
  if (recheck.length) {
    try {
      after(() => Promise.all(recheck.map((r) => checkOne(admin, r, 8000).catch(() => null))).then(() => undefined));
    } catch {
      // Outside a request (tests, scripts): nothing to schedule.
    }
  }
  const results = head;
  let rows = results.slice(0, limit);

  if (rows.length) {
    const { data: saved } = await supabase.from("saved_opportunities").select("opportunity_id").eq("user_id", userId).in("opportunity_id", rows.map((r) => r.id));
    const savedIds = new Set((saved ?? []).map((s) => s.opportunity_id as string));
    rows = rows.map((r) => ({ ...r, saved: savedIds.has(r.id) }));
  }
  return {
    rows: rows as ScoredRow[],
    profileIsEmpty: profile.skills.length === 0 && profile.preferredTitles.length === 0,
    roles: profile.preferredTitles,
    skillGaps: skillGaps(profile, pool),
  };
}

/**
 * The skills that most often stop the right kind of job (your role, a way of
 * working and place that suit you) from being a best match. Only a hint:
 * people add the ones they really have.
 */
function skillGaps(profile: MatchProfile, pool: SearchRow[]): string[] {
  if (!profile.skills.length) return [];
  const mine = new Set(profile.skills.map(skillKey));
  const counts = new Map<string, number>();
  for (const r of pool) {
    if (!isRelevant(profile, r.title)) continue;
    const m = scoreMatch(profile, { ...r, description: r.excerpt });
    const f = (k: string) => m.factors.find((x) => x.key === k)?.status;
    if (f("title") !== "match" || f("arrangement") === "mismatch" || f("location") === "mismatch") continue;
    for (const sk of r.skills ?? []) if (!mine.has(skillKey(sk))) counts.set(sk, (counts.get(sk) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
}

/** Home's matches are jobs posted in the last week. */
export const BEST_WITHIN_DAYS = 7;

/** Below this, a job isn't shown as a match on Home even if it's the right kind of role. */
export const MIN_BEST_SCORE = 45;

/** A job that can't work for you: not your kind of role, the wrong way of working, or it can't hire where you live. */
function ruledOut(m: MatchResult): boolean {
  return ["title", "arrangement", "location"].some((k) => m.factors.find((f) => f.key === k)?.status === "mismatch");
}

const parseBestParams = (): DiscoverParams => parseDiscoverParams({ sort: "newest" });
