import { LocalTime } from "@/components/motion/local-time";
import type { Metadata } from "next";
import Link from "next/link";
import { CountUp } from "@/components/motion/count-up";
import { InstallBanner } from "@/components/pwa/app-controls";
import { Bell, Bookmark, BriefcaseBusiness, Compass, Upload, Wrench } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { profileCompletion } from "@/lib/profile-completion";
import { createClient } from "@/lib/supabase/server";
import { MatchBadge } from "@/components/discover/match-badge";
import { payFor } from "@/components/discover/opportunity-card";
import { parseDiscoverParams } from "@/lib/discovery-params";
import { searchOpportunities } from "@/server/discovery";

export const metadata: Metadata = { title: "Overview" };

const CLOSED_EMPLOYMENT = ["rejected", "withdrawn", "no_response", "offer"];
const CLOSED_FREELANCE = ["awarded", "declined", "withdrawn", "no_response"];

export default async function OverviewPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const now = new Date().toISOString();

  const count = { count: "exact" as const, head: true };
  const [profile, skills, experience, education, cvs, saved, activeJobs, activeGigs, reminders] = await Promise.all([
    supabase.from("candidate_profiles").select("headline, summary, country, preferred_titles").eq("user_id", user.id).maybeSingle(),
    supabase.from("profile_skills").select("id", count).eq("user_id", user.id),
    supabase.from("work_experiences").select("id", count).eq("user_id", user.id),
    supabase.from("educations").select("id", count).eq("user_id", user.id),
    supabase.from("documents").select("id", count).eq("user_id", user.id).eq("kind", "cv").is("deleted_at", null),
    supabase.from("saved_opportunities").select("id", count).eq("user_id", user.id),
    supabase
      .from("applications")
      .select("id", count)
      .eq("user_id", user.id)
      .eq("kind", "employment")
      .is("deleted_at", null)
      .not("status", "in", `(${CLOSED_EMPLOYMENT.join(",")})`),
    supabase
      .from("applications")
      .select("id", count)
      .eq("user_id", user.id)
      .eq("kind", "freelance")
      .is("deleted_at", null)
      .not("status", "in", `(${CLOSED_FREELANCE.join(",")})`),
    supabase
      .from("reminders")
      .select("id, title, due_at, kind")
      .eq("user_id", user.id)
      .is("completed_at", null)
      .order("due_at")
      .limit(6),
  ]);

  // Top matches among recent listings; failures here shouldn't break the page.
  const recommended = await searchOpportunities(user.id, parseDiscoverParams({ posted: "14" }))
    .then((r) => r.rows.filter((row) => (row.match.score ?? 0) >= 60).slice(0, 4))
    .catch(() => null);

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

  const firstName = user.fullName?.split(" ")[0];
  const stats = [
    { label: "Saved opportunities", value: saved.count ?? 0, href: "/saved", icon: Bookmark },
    { label: "Active applications", value: activeJobs.count ?? 0, href: "/applications", icon: BriefcaseBusiness },
    { label: "Active proposals", value: activeGigs.count ?? 0, href: "/freelance", icon: Wrench },
  ];
  const quickActions = [
    { label: "Discover opportunities", href: "/discover", icon: Compass },
    { label: "Add application", href: "/applications", icon: BriefcaseBusiness },
    { label: "Upload CV", href: "/documents", icon: Upload },
    { label: "Create proposal", href: "/freelance", icon: Wrench },
    { label: "Set reminder", href: "/reminders", icon: Bell },
  ];

  return (
    <>
      <PageHeader title={firstName ? `Welcome, ${firstName}` : "Welcome"} description="Here's where things stand." />
      <InstallBanner />

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map(({ label, value, href, icon: Icon }) => (
          <Link key={label} href={href} className="rounded-xl border border-line bg-surface p-5 transition-[border-color,transform,box-shadow] duration-200 ease-[var(--ease-soft)] hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-[0_6px_20px_-12px_rgb(47_95_214/0.45)]">
            <div className="flex items-center justify-between text-sm text-ink-soft">
              {label}
              <Icon className="size-4" aria-hidden />
            </div>
            <p className="mt-2 text-3xl font-semibold tabular-nums"><CountUp value={value} /></p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <Link href="/reminders" className="hover:underline">
                Upcoming
              </Link>
            </CardTitle>
            <CardDescription>Interviews, deadlines and follow-ups due next.</CardDescription>
          </CardHeader>
          <CardContent>
            {reminders.error ? (
              <p className="text-sm text-danger-600">We couldn&apos;t load your reminders. Refresh to try again.</p>
            ) : reminders.data && reminders.data.length > 0 ? (
              <ul className="divide-y divide-line">
                {reminders.data.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span>{r.title}</span>
                    <time className={r.due_at < now ? "font-medium text-danger-600" : "text-ink-faint"} dateTime={r.due_at}>
                      {r.due_at < now ? "Overdue · " : ""}
                      <LocalTime iso={r.due_at} />
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-soft">
                Nothing scheduled yet. Interviews, deadlines and follow-ups you add will appear here.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Profile strength</CardTitle>
            <CardDescription>A complete profile gives better matches and tailored CVs.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-semibold tabular-nums">{completion.percent}%</span>
              </div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={completion.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Profile completion"
              >
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${completion.percent}%` }} />
              </div>
            </div>
            {completion.missing.length > 0 ? (
              <ul className="space-y-1.5 text-sm text-ink-soft">
                {completion.missing.slice(0, 4).map((m) => (
                  <li key={m.key}>· {m.label}</li>
                ))}
              </ul>
            ) : null}
            <Link href="/profile" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Go to profile
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Recommended for you</CardTitle>
            <CardDescription>Good matches from the last two weeks, based on your profile.</CardDescription>
          </div>
          <Link href="/discover" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            See all
          </Link>
        </CardHeader>
        <CardContent>
          {recommended === null ? (
            <p className="text-sm text-danger-600">We couldn&apos;t load recommendations right now.</p>
          ) : recommended.length === 0 ? (
            <p className="text-sm text-ink-soft">
              No strong matches yet. Adding skills and target roles to{" "}
              <Link href="/profile" className="text-brand-700 hover:underline">
                your profile
              </Link>{" "}
              helps, or{" "}
              <Link href="/discover" className="text-brand-700 hover:underline">
                browse everything
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {recommended.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href={`/discover/${r.id}`} className="font-medium hover:text-brand-700 hover:underline">
                      {r.title}
                    </Link>
                    <p className="truncate text-sm text-ink-soft">{[r.organisation_name, r.location_text, payFor(r)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <MatchBadge match={r.match} className="shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section className="mt-6" aria-labelledby="quick-actions">
        <h2 id="quick-actions" className="mb-3 text-sm font-semibold text-ink-soft">
          Quick actions
        </h2>
        <div className="flex flex-wrap gap-2">
          {quickActions.map(({ label, href, icon: Icon }) => (
            <Link key={label} href={href} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Icon aria-hidden /> {label}
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
