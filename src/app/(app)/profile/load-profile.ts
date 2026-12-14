import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { RecordRow } from "./record-section";
import type { SkillRow } from "./skills-section";

/** Everything the profile and profile-variant pages need, loaded in parallel. */
export async function loadProfile(userId: string) {
  const supabase = await createClient();
  const [profile, skills, experiences, educations, certifications, portfolio, variants] = await Promise.all([
    supabase.from("candidate_profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("profile_skills")
      .select("id, proficiency, years_experience, skills(name, category)")
      .eq("user_id", userId)
      .order("created_at"),
    supabase.from("work_experiences").select("*").eq("user_id", userId).order("is_current", { ascending: false }).order("start_date", { ascending: false }),
    supabase.from("educations").select("*").eq("user_id", userId).order("completion_date", { ascending: false, nullsFirst: true }),
    supabase.from("certifications").select("*").eq("user_id", userId).order("issue_date", { ascending: false, nullsFirst: false }),
    supabase.from("portfolio_items").select("*").eq("user_id", userId).order("sort_order").order("created_at", { ascending: false }),
    supabase.from("profile_variants").select("*").eq("user_id", userId).order("is_default", { ascending: false }).order("name"),
  ]);

  const failed = [profile, skills, experiences, educations, certifications, portfolio, variants].find((r) => r.error);
  if (failed?.error) throw new Error(`Could not load profile: ${failed.error.message}`);

  const skillRows: SkillRow[] = (skills.data ?? []).map((s) => {
    const skill = (Array.isArray(s.skills) ? s.skills[0] : s.skills) as { name: string; category: string } | null;
    return {
      id: s.id,
      name: skill?.name ?? "Unknown skill",
      category: skill?.category ?? "technical",
      proficiency: s.proficiency,
      years_experience: s.years_experience === null ? null : Number(s.years_experience),
    };
  });

  let photoUrl: string | null = null;
  if (profile.data?.photo_path) {
    const { data } = await supabase.storage.from("avatars").createSignedUrl(profile.data.photo_path, 60 * 60);
    photoUrl = data?.signedUrl ?? null;
  }

  return {
    supabase,
    profile: profile.data as Record<string, unknown> | null,
    photoUrl,
    skills: skillRows,
    experiences: (experiences.data ?? []) as RecordRow[],
    educations: (educations.data ?? []) as RecordRow[],
    certifications: (certifications.data ?? []) as RecordRow[],
    portfolio: (portfolio.data ?? []) as RecordRow[],
    variants: (variants.data ?? []) as RecordRow[],
  };
}
