import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { companyKey, type ReplyStats, type SalaryRow } from "@/lib/trust";

/** Reply scores for several companies at once (totals only; companies under 5 members are left out). */
export async function replyStatsFor(names: (string | null | undefined)[]): Promise<Map<string, ReplyStats>> {
  const keys = [...new Set(names.map(companyKey).filter(Boolean))].slice(0, 100);
  const out = new Map<string, ReplyStats>();
  if (!keys.length) return out;
  try {
    const { data } = await createAdminClient().rpc("employer_reply_stats", { p_keys: keys });
    for (const r of (data ?? []) as { company_key: string; applicants: number; replied: number; median_days: number | string | null }[]) {
      out.set(r.company_key, { applicants: Number(r.applicants), replied: Number(r.replied), medianDays: r.median_days === null ? null : Number(r.median_days) });
    }
  } catch {
    // A missing score never breaks a page.
  }
  return out;
}

export async function replyStatsOf(name: string | null | undefined): Promise<ReplyStats | null> {
  return (await replyStatsFor([name])).get(companyKey(name)) ?? null;
}

/** What members in this role earn, in this city and country (3+ people, or nothing). */
export async function salaryFor(supabase: SupabaseClient, title: string, country: string | null, city: string | null): Promise<SalaryRow[]> {
  if (!title || !country) return [];
  const { data } = await supabase.rpc("salary_insights", { p_title: title, p_country: country, p_city: city });
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    scope: r.scope as "city" | "country",
    currency: String(r.currency),
    people: Number(r.people),
    low: Number(r.low),
    median: Number(r.median),
    high: Number(r.high),
  }));
}

export type SharedQuestion = { role_title: string; stage: string | null; question: string; asked_month: string };

/** Interview questions members were asked at a company (no names). */
export async function interviewQuestionsFor(supabase: SupabaseClient, organisation: string | null | undefined, limit = 30): Promise<SharedQuestion[]> {
  const key = companyKey(organisation);
  if (!key) return [];
  const { data } = await supabase.rpc("company_interview_questions", { p_key: key, p_limit: limit });
  return (data ?? []) as SharedQuestion[];
}

/** How many other members offer referrals at a company. */
export async function referralCount(supabase: SupabaseClient, organisation: string | null | undefined): Promise<number> {
  const key = companyKey(organisation);
  if (!key) return 0;
  const { data } = await supabase.rpc("referral_offer_count", { p_key: key });
  return Number(data ?? 0);
}
