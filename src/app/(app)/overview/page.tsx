import type { Metadata } from "next";
import { Suspense } from "react";
import { HomeMore, HomeMoreSkeleton, WeekAndTools } from "@/components/overview/home-more";
import { HomeView } from "@/components/overview/home-view";
import { requireOnboardedUser } from "@/lib/auth/session";
import { profileCompletion } from "@/lib/profile-completion";
import { createClient } from "@/lib/supabase/server";
import { bestMatches, type ScoredRow } from "@/server/discovery";

export const metadata: Metadata = { title: "Home" };

const ACTIVE_EMPLOYMENT = ["preparing", "applied", "assessment", "interview"];
const ACTIVE_FREELANCE = ["evaluating", "proposal_drafting", "proposal_submitted", "client_engaged", "discussion", "negotiation"];

export default async function OverviewPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const count = { count: "exact" as const, head: true };

  const [profile, skills, experience, education, cvs, saved, active, interviews, offers, reminders, matches] = await Promise.all([
    supabase.from("candidate_profiles").select("headline, summary, country, preferred_titles").eq("user_id", user.id).maybeSingle(),
    supabase.from("profile_skills").select("id", count).eq("user_id", user.id),
    supabase.from("work_experiences").select("id", count).eq("user_id", user.id),
    supabase.from("educations").select("id", count).eq("user_id", user.id),
    supabase.from("documents").select("id", count).eq("user_id", user.id).eq("kind", "cv").is("deleted_at", null),
    supabase.from("saved_opportunities").select("id", count).eq("user_id", user.id),
    supabase.from("applications").select("id", count).eq("user_id", user.id).is("deleted_at", null).in("status", [...ACTIVE_EMPLOYMENT, ...ACTIVE_FREELANCE]),
    supabase.from("applications").select("id", count).eq("user_id", user.id).is("deleted_at", null).in("status", ["interview", "discussion"]),
    supabase.from("applications").select("id", count).eq("user_id", user.id).is("deleted_at", null).in("status", ["offer", "negotiation"]),
    supabase.from("reminders").select("id, title, due_at").eq("user_id", user.id).is("completed_at", null).order("due_at").limit(3),
    // Strongest matches across every open listing, best first; a failure here mustn't break Home.
    bestMatches(user.id, 10)
      .then((r) => r.rows)
      .catch(() => [] as ScoredRow[]),
  ]);

  const completion = profileCompletion({
    fullName: user.fullName,
    headline: profile.data?.headline ?? null,
    summary: profile.data?.summary ?? null,
    country: profile.data?.country ?? null,
    preferredTitles: profile.data?.preferred_titles ?? [],
    skillsCount: skills.count ?? 0,
    experienceCount: experience.count ?? 0,
    educationCount: education.count ?? 0,
    hasCv: (cvs.count ?? 0) > 0,
  });
  const h = new Date().getUTCHours();

  return (
    <HomeView
      data={{
        firstName: user.fullName?.split(" ")[0] ?? null,
        greeting: h < 11 ? "Morning" : h < 17 ? "Hi" : "Evening",
        matches,
        counts: { saved: saved.count ?? 0, active: active.count ?? 0, interviews: interviews.count ?? 0, offers: offers.count ?? 0 },
        reminders: (reminders.data ?? []) as { id: string; title: string; due_at: string }[],
        completion,
      }}
      below={
        <>
          {/* Goal, tools and a tip (quick), then jobs that load in after the top of the page. */}
          <Suspense fallback={null}>
            <WeekAndTools userId={user.id} />
          </Suspense>
          <Suspense fallback={<HomeMoreSkeleton />}>
            <HomeMore userId={user.id} />
          </Suspense>
        </>
      }
    />
  );
}
