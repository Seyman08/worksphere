import type { Metadata } from "next";
import { Suspense } from "react";
import { HomeMore, HomeMoreSkeleton, WeekAndTools } from "@/components/overview/home-more";
import { HomeView } from "@/components/overview/home-view";
import { PickUp } from "@/components/overview/pick-up";
import { requireOnboardedUser } from "@/lib/auth/session";
import { profileCompletion } from "@/lib/profile-completion";
import { after } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { refreshJobsForUser } from "@/server/ingestion/profile-search";
import { bestMatches, type ScoredRow } from "@/server/discovery";

export const metadata: Metadata = { title: "Home" };
// Room for the background job search Home can start.
export const maxDuration = 60;

const ACTIVE_EMPLOYMENT = ["preparing", "applied", "assessment", "interview"];
const ACTIVE_FREELANCE = ["evaluating", "proposal_drafting", "proposal_submitted", "client_engaged", "discussion", "negotiation"];

export default async function OverviewPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const count = { count: "exact" as const, head: true };

  const fortnight = new Date(new Date().getTime() - 14 * 86_400_000).toISOString();
  const [profile, skills, experience, education, cvs, saved, active, interviews, offers, reminders, matches, drafts, asks] = await Promise.all([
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
    bestMatches(user.id, 10).catch(() => ({ rows: [] as ScoredRow[], roles: [] as string[], profileIsEmpty: true, skillGaps: [] as string[] })),
    // Pick up where you left off: unfinished forms, and jobs you went to apply for elsewhere.
    supabase.from("drafts").select("key, title, path, updated_at").eq("user_id", user.id).gte("updated_at", fortnight).order("updated_at", { ascending: false }).limit(3),
    supabase
      .from("outbound_applies")
      .select("opportunity_id, clicked_at, answer, answered_at, opportunity:opportunities(title, organisation_name)")
      .eq("user_id", user.id)
      .gte("clicked_at", fortnight)
      .or("answer.is.null,answer.eq.later")
      .order("clicked_at", { ascending: false })
      .limit(10),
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

  // Too few jobs that fit? Ask the job sites for their roles now (in the
  // background, at most every 3 hours) so better matches arrive in a minute.
  let searching = false;
  if (matches.rows.length < 3 && matches.roles.length) {
    const { data: last } = await supabase.from("candidate_profiles").select("last_job_search_at").eq("user_id", user.id).maybeSingle();
    const lastAt = last?.last_job_search_at ? new Date(last.last_job_search_at as string).getTime() : 0;
    const now = new Date().getTime();
    if (now - lastAt > 3 * 3_600_000) {
      searching = true;
      after(() => refreshJobsForUser(createAdminClient(), user.id).catch((e) => console.error("[home] job search", e)));
    } else if (now - lastAt < 5 * 60_000) searching = true;
  }

  // Ask about a job a little while after you went to apply (not straight away), and
  // "Not yet" asks again the next day. Skip ones already marked applied.
  const nowMs = new Date().getTime();
  const askRows = ((asks.data ?? []) as unknown as { opportunity_id: string; clicked_at: string; answer: string | null; answered_at: string | null; opportunity: { title: string; organisation_name: string | null } | { title: string; organisation_name: string | null }[] | null }[])
    .filter((a) => nowMs - new Date(a.clicked_at).getTime() > 10 * 60_000)
    .filter((a) => a.answer !== "later" || !a.answered_at || nowMs - new Date(a.answered_at).getTime() > 20 * 3_600_000);
  const askIds = askRows.map((a) => a.opportunity_id);
  const { data: tracked } = askIds.length
    ? await supabase.from("applications").select("opportunity_id, status").eq("user_id", user.id).in("opportunity_id", askIds).is("deleted_at", null)
    : { data: [] };
  const alreadySent = new Set((tracked ?? []).filter((t) => !["saved", "preparing", "evaluating", "proposal_drafting"].includes(t.status as string)).map((t) => t.opportunity_id as string));
  const pickUp = {
    drafts: (drafts.data ?? []) as { key: string; title: string; path: string; updated_at: string }[],
    asks: askRows
      .filter((a) => !alreadySent.has(a.opportunity_id))
      .slice(0, 3)
      .map((a) => {
        const o = Array.isArray(a.opportunity) ? a.opportunity[0] : a.opportunity;
        return { opportunity_id: a.opportunity_id, clicked_at: a.clicked_at, title: o?.title ?? "this job", organisation_name: o?.organisation_name ?? null };
      }),
  };

  return (
    <HomeView
      top={<PickUp data={pickUp} />}
      data={{
        firstName: user.fullName?.split(" ")[0] ?? null,
        greeting: h < 11 ? "Morning" : h < 17 ? "Hi" : "Evening",
        matches: matches.rows,
        roles: matches.roles,
        searching,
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
