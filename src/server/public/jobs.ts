import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Public job pages read with the server's own access, so only these fields of
 * public listings are ever shown to visitors who aren't signed in. Personal
 * listings people added for themselves are never public.
 */
export type PublicJob = {
  id: string;
  title: string;
  category: string;
  organisation_name: string | null;
  location_text: string | null;
  city: string | null;
  country: string | null;
  arrangement: string;
  description: string | null;
  apply_url: string | null;
  original_url: string | null;
  published_at: string | null;
  discovered_at: string;
  expires_at: string | null;
  deadline_at: string | null;
  status: string;
  open: boolean;
  source_key: string | null;
  source_name: string | null;
  /** The kind of source: "ats_board" means the company's own careers site. */
  source_kind: string | null;
  /** Open reports from members (scam, fee, misleading…). */
  open_reports: number;
  salary: { min: number | null; max: number | null; currency: string | null; period: string | null } | null;
  employment_type: string | null;
};

/** Sources whose jobs mustn't be passed on to Google (their terms say so). */
export const NOT_FOR_SEARCH_ENGINES = new Set(["himalayas"]);

export const getPublicJob = cache(async (id: string): Promise<PublicJob | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const admin = createAdminClient();
  const { data: o } = await admin
    .from("opportunities")
    .select("id, title, category, organisation_name, location_text, city, country, arrangement, description, apply_url, original_url, published_at, discovered_at, expires_at, deadline_at, status, is_user_submitted, open_proof_until, source:opportunity_sources!opportunities_primary_source_id_fkey(key, name, kind), employment_details(salary_min, salary_max, salary_currency, salary_period, employment_type)")
    .eq("id", id)
    .eq("is_user_submitted", false)
    .maybeSingle();
  if (!o) return null;
  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  const src = one(o.source as { key: string; name: string; kind: string } | { key: string; name: string; kind: string }[] | null);
  const { data: reports } = await admin.rpc("opportunity_open_report_count", { p_opportunity: o.id });
  const e = one(o.employment_details as Record<string, unknown> | Record<string, unknown>[] | null);
  const hosted = src?.key === "worksphere";
  const open = o.status === "active" && (hosted || (o.open_proof_until != null && new Date(o.open_proof_until as string).getTime() > Date.now()));
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    id: o.id as string,
    title: o.title as string,
    category: o.category as string,
    organisation_name: (o.organisation_name as string | null) ?? null,
    location_text: (o.location_text as string | null) ?? null,
    city: (o.city as string | null) ?? null,
    country: (o.country as string | null) ?? null,
    arrangement: o.arrangement as string,
    description: (o.description as string | null) ?? null,
    apply_url: (o.apply_url as string | null) ?? null,
    original_url: (o.original_url as string | null) ?? null,
    published_at: (o.published_at as string | null) ?? null,
    discovered_at: o.discovered_at as string,
    expires_at: (o.expires_at as string | null) ?? null,
    deadline_at: (o.deadline_at as string | null) ?? null,
    status: o.status as string,
    open,
    source_key: src?.key ?? null,
    source_name: src?.name ?? null,
    source_kind: src?.kind ?? null,
    open_reports: Number(reports ?? 0),
    salary: e && (e.salary_min != null || e.salary_max != null) ? { min: num(e.salary_min), max: num(e.salary_max), currency: (e.salary_currency as string | null) ?? null, period: (e.salary_period as string | null) ?? null } : null,
    employment_type: (e?.employment_type as string | null) ?? null,
  };
});
