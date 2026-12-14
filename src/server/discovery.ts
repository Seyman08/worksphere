import "server-only";
import { createClient } from "@/lib/supabase/server";
import { MATCH_POOL, PAGE_SIZE, effectiveSort, toSearchArgs, type DiscoverParams } from "@/lib/discovery-params";
import { scoreMatch, toMatchProfile, type MatchProfile, type MatchResult } from "@/lib/matching";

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
  skills: string[];
  total_count: number;
};

export type ScoredRow = SearchRow & { match: MatchResult; saved: boolean };

export async function loadMatchProfile(userId: string): Promise<MatchProfile> {
  const supabase = await createClient();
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
  };
}

export async function searchOpportunities(userId: string, params: DiscoverParams) {
  const supabase = await createClient();
  const [{ data, error }, profile] = await Promise.all([
    supabase.rpc("search_opportunities", toSearchArgs(params)),
    loadMatchProfile(userId),
  ]);
  if (error) throw new Error(`Search failed: ${error.message}`);

  const rows = ((data ?? []) as Record<string, unknown>[]).map(normaliseRow);
  const total = rows[0]?.total_count ?? 0;
  let scored = rows.map((r) => ({ ...r, match: scoreMatch(profile, r), saved: false }));

  const byMatch = effectiveSort(params) === "match";
  if (byMatch) {
    scored = scored
      .sort((a, b) => (b.match.score ?? -1) - (a.match.score ?? -1))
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
    pageCount: Math.max(1, Math.ceil((byMatch ? Math.min(total, MATCH_POOL) : total) / PAGE_SIZE)),
    matchCapped: byMatch && total > MATCH_POOL,
    profileIsEmpty: profile.skills.length === 0 && profile.preferredTitles.length === 0,
  };
}
