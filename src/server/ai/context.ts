import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Builds the facts the AI may use. Everything comes from the user's own
 * profile (optionally narrowed by a profile version) or the listing.
 */

export type ExperienceFact = {
  id: string;
  job_title: string;
  organisation: string;
  employment_type: string | null;
  location_text: string | null;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  responsibilities: string | null;
  achievements: string[];
  skills_used: string[];
};
export type EducationFact = { id: string; institution: string; qualification: string; field_of_study: string | null; completion_date: string | null; is_current: boolean; grade: string | null };
export type PortfolioFact = { id: string; title: string; role: string | null; description: string | null; technologies: string[]; project_url: string | null };
export type CertificationFact = { id: string; name: string; issuer: string | null; issue_date: string | null };

export type ProfileFacts = {
  fullName: string;
  email: string;
  phone: string | null;
  location: string | null;
  headline: string | null;
  summary: string | null;
  experiences: ExperienceFact[];
  skills: { id: string; name: string }[];
  education: EducationFact[];
  certifications: CertificationFact[];
  portfolio: PortfolioFact[];
};

const month = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "");

export async function loadProfileFacts(supabase: SupabaseClient, userId: string, variantId?: string | null): Promise<ProfileFacts> {
  const [user, profile, exp, skills, edu, certs, portfolio, variant] = await Promise.all([
    supabase.from("users").select("full_name, email").eq("id", userId).single(),
    supabase.from("candidate_profiles").select("headline, summary, phone, city, country, location_text").eq("user_id", userId).maybeSingle(),
    supabase.from("work_experiences").select("*").eq("user_id", userId).order("start_date", { ascending: false }),
    supabase.from("profile_skills").select("id, skills(name)").eq("user_id", userId),
    supabase.from("educations").select("*").eq("user_id", userId).order("completion_date", { ascending: false, nullsFirst: true }),
    supabase.from("certifications").select("id, name, issuer, issue_date").eq("user_id", userId),
    supabase.from("portfolio_items").select("*").eq("user_id", userId).order("sort_order"),
    variantId
      ? supabase.from("profile_variants").select("*").eq("id", variantId).eq("user_id", userId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const v = variant.data as Record<string, unknown> | null;
  const pick = <T extends { id: string }>(rows: T[], key: string): T[] => {
    const ids = v ? (v[key] as string[] | undefined) : undefined;
    return ids ? rows.filter((r) => ids.includes(r.id)) : rows;
  };
  const p = (profile.data ?? {}) as Record<string, string | null>;

  return {
    fullName: (user.data?.full_name as string) ?? "",
    email: (user.data?.email as string) ?? "",
    phone: p.phone ?? null,
    location: p.location_text ?? ([p.city, p.country].filter(Boolean).join(", ") || null),
    headline: (v?.headline_override as string) || p.headline || null,
    summary: (v?.summary_override as string) || p.summary || null,
    experiences: pick((exp.data ?? []) as ExperienceFact[], "included_experience_ids"),
    skills: pick(
      (skills.data ?? []).map((s) => {
        const k = s.skills as { name: string } | { name: string }[] | null;
        return { id: s.id as string, name: (Array.isArray(k) ? k[0]?.name : k?.name) ?? "" };
      }),
      "included_skill_ids",
    ).filter((s) => s.name),
    education: pick((edu.data ?? []) as EducationFact[], "included_education_ids"),
    certifications: (certs.data ?? []) as CertificationFact[],
    portfolio: pick((portfolio.data ?? []) as PortfolioFact[], "included_portfolio_ids"),
  };
}

/** Profile as prompt text, with ids so the model can reference items. */
export function profileToPrompt(f: ProfileFacts): string {
  const lines: string[] = [];
  lines.push(`Name: ${f.fullName}`);
  if (f.headline) lines.push(`Headline: ${f.headline}`);
  if (f.location) lines.push(`Location: ${f.location}`);
  if (f.summary) lines.push(`Summary: ${f.summary}`);
  lines.push("", "EXPERIENCE:");
  for (const e of f.experiences) {
    lines.push(`- [id ${e.id}] ${e.job_title} at ${e.organisation} (${month(e.start_date)} – ${e.is_current ? "present" : month(e.end_date)})${e.employment_type ? `, ${e.employment_type}` : ""}`);
    if (e.responsibilities) lines.push(`  Responsibilities: ${e.responsibilities}`);
    for (const a of e.achievements) lines.push(`  Achievement: ${a}`);
    if (e.skills_used.length) lines.push(`  Skills used: ${e.skills_used.join(", ")}`);
  }
  if (!f.experiences.length) lines.push("(none listed)");
  lines.push("", "SKILLS:");
  lines.push(f.skills.length ? f.skills.map((s) => `[id ${s.id}] ${s.name}`).join("; ") : "(none listed)");
  lines.push("", "EDUCATION:");
  for (const e of f.education) lines.push(`- [id ${e.id}] ${e.qualification}${e.field_of_study ? ` in ${e.field_of_study}` : ""}, ${e.institution}${e.grade ? `, ${e.grade}` : ""}${e.completion_date ? ` (${month(e.completion_date)})` : e.is_current ? " (in progress)" : ""}`);
  if (!f.education.length) lines.push("(none listed)");
  if (f.certifications.length) {
    lines.push("", "CERTIFICATIONS:");
    for (const c of f.certifications) lines.push(`- ${c.name}${c.issuer ? `, ${c.issuer}` : ""}`);
  }
  lines.push("", "PORTFOLIO:");
  for (const p of f.portfolio) lines.push(`- [id ${p.id}] ${p.title}${p.role ? ` (${p.role})` : ""}: ${p.description ?? ""}${p.technologies.length ? ` [${p.technologies.join(", ")}]` : ""}`);
  if (!f.portfolio.length) lines.push("(none listed)");
  return lines.join("\n");
}

/** All trusted text, for checking that numbers in the output aren't invented. */
export function profileSourceText(f: ProfileFacts): string {
  return profileToPrompt(f);
}

/** skills: the job's own skill list, when it has one (used to show what the CV covers). */
export type ListingContext = { title: string; organisation: string | null; text: string; skills?: string[] };

/** The job or project, from the record and its linked listing. */
export async function loadListingContext(supabase: SupabaseClient, userId: string, applicationId: string): Promise<{ listing: ListingContext; record: Record<string, unknown> } | null> {
  const { data: record } = await supabase
    .from("applications")
    .select("*, opportunity:opportunities(title, organisation_name, description, requirements, application_instructions, opportunity_skills(skills(name)))")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!record) return null;
  const opp = (Array.isArray(record.opportunity) ? record.opportunity[0] : record.opportunity) as Record<string, unknown> | null;
  const skills = ((opp?.opportunity_skills as { skills: { name: string } | { name: string }[] | null }[] | undefined) ?? [])
    .map((s) => (Array.isArray(s.skills) ? s.skills[0]?.name : s.skills?.name))
    .filter(Boolean);
  const parts = [
    (opp?.description as string) ?? (record.description as string) ?? "",
    Array.isArray(opp?.requirements) && (opp?.requirements as string[]).length ? `Requirements:\n${(opp?.requirements as string[]).join("\n")}` : "",
    skills.length ? `Skills mentioned: ${skills.join(", ")}` : "",
    record.deliverables && (record.deliverables as string[]).length ? `Deliverables:\n${(record.deliverables as string[]).join("\n")}` : "",
    record.notes ? `User's notes about this: ${record.notes}` : "",
  ].filter(Boolean);
  return {
    record: record as Record<string, unknown>,
    listing: {
      title: (record.title as string) ?? (opp?.title as string),
      organisation: (record.organisation_name as string) ?? (opp?.organisation_name as string) ?? null,
      text: parts.join("\n\n").slice(0, 12000) || "(No description saved. Base the output on the title only and say so.)",
      skills: skills as string[],
    },
  };
}
