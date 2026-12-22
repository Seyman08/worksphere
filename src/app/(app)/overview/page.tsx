import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Compass, Search } from "lucide-react";
import { SaveButton } from "@/components/discover/save-button";
import { payFor } from "@/components/discover/opportunity-card";
import { CountUp } from "@/components/motion/count-up";
import { LocalTime } from "@/components/motion/local-time";
import { HomeMore, HomeMoreSkeleton, WeekAndTools } from "@/components/overview/home-more";
import { MatchRing } from "@/components/overview/match-ring";
import { InstallBanner } from "@/components/pwa/app-controls";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { profileCompletion } from "@/lib/profile-completion";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { bestMatches, type ScoredRow } from "@/server/discovery";

export const metadata: Metadata = { title: "Home" };

const ACTIVE_EMPLOYMENT = ["preparing", "applied", "assessment", "interview"];
const ACTIVE_FREELANCE = ["evaluating", "proposal_drafting", "proposal_submitted", "client_engaged", "discussion", "negotiation"];
const TINTS = [
  "bg-brand-100 text-brand-700",
  "bg-success-50 text-success-900",
  "bg-danger-50 text-danger-900",
  "bg-sun text-sun-ink",
];

const greeting = () => {
  const h = new Date().getUTCHours();
  return h < 11 ? "Morning" : h < 17 ? "Hi" : "Evening";
};

function JobInitial({ name, i, className }: { name: string | null; i: number; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl text-lg font-black", TINTS[i % TINTS.length], className)}>
      {(name ?? "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

export default async function OverviewPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const count = { count: "exact" as const, head: true };

  const [profile, skills, experience, education, cvs, saved, active, interviews, offers, reminders] = await Promise.all([
    supabase.from("candidate_profiles").select("headline, summary, country, preferred_titles").eq("user_id", user.id).maybeSingle(),
    supabase.from("profile_skills").select("id", count).eq("user_id", user.id),
    supabase.from("work_experiences").select("id", count).eq("user_id", user.id),
    supabase.from("educations").select("id", count).eq("user_id", user.id),
    supabase.from("documents").select("id", count).eq("user_id", user.id).eq("kind", "cv").is("deleted_at", null),
    supabase.from("saved_opportunities").select("id", count).eq("user_id", user.id),
    supabase.from("applications").select("id", count).eq("user_id", user.id).is("deleted_at", null).in("status", [...ACTIVE_EMPLOYMENT, ...ACTIVE_FREELANCE]),
    supabase.from("applications").select("id", count).eq("user_id", user.id).is("deleted_at", null).in("status", ["interview", "discussion"]),
    supabase.from("applications").select("id", count).eq("user_id", user.id).is("deleted_at", null).in("status", ["offer", "negotiation"]),
    supabase.from("reminders").select("id, title, due_at, kind").eq("user_id", user.id).is("completed_at", null).order("due_at").limit(3),
  ]);

  // Strongest matches across every open listing, best first; a failure here mustn't break Home.
  const matches = await bestMatches(user.id, 10)
    .then((r) => r.rows)
    .catch(() => [] as ScoredRow[]);
  const best = matches[0] ?? null;
  const more = matches.slice(1, 4);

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
    { label: "Saved jobs", value: saved.count ?? 0, href: "/saved", tone: "bg-surface", num: "text-brand-600", text: "text-ink-soft" },
    { label: "Applied", value: active.count ?? 0, href: "/applications", tone: "bg-surface", num: "text-brand-600", text: "text-ink-soft" },
    { label: "Interviews", value: interviews.count ?? 0, href: "/applications", tone: "bg-sun", num: "text-sun-ink", text: "text-sun-ink" },
    { label: "Offers waiting", value: offers.count ?? 0, href: "/applications", tone: "bg-success-50", num: "text-success-900", text: "text-success-900" },
  ];
  const fits = best?.match.factors.filter((f) => f.status === "match").slice(0, 3) ?? [];
  const dayBadge = (iso: string, i: number) => {
    const d = new Date(iso);
    return (
      <span className={cn("flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl text-[11px] font-black leading-tight", ["bg-brand-600 text-white", "bg-[#f5b942] text-[#3d2600]", "bg-danger-500 text-white"][i % 3])}>
        {d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }).toUpperCase()}
        <span>{d.getUTCDate()}</span>
      </span>
    );
  };

  return (
    <>
      <InstallBanner />
      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Welcome and search */}
        <section className="relative overflow-hidden rounded-[2rem] bg-brand-600 p-6 text-white sm:p-8 lg:col-span-6">
          <div aria-hidden className="absolute -right-12 -top-12 size-56 rounded-full bg-brand-500" />
          <div aria-hidden className="absolute -bottom-20 right-16 size-44 rounded-full bg-brand-700" />
          <div className="relative">
            <p className="text-sm font-extrabold text-white/85">
              {greeting()}
              {firstName ? `, ${firstName}` : ""}
            </p>
            <h1 className="mt-1 text-[1.75rem] font-black leading-tight sm:text-4xl">Let&apos;s land this one.</h1>
            <form action="/discover" method="get" role="search" className="mt-5 flex h-12 max-w-lg sm:h-14 items-center gap-2 rounded-full bg-white pl-5 pr-1.5 text-[#12193a]">
              <Search className="size-5 shrink-0 text-[#56608a]" aria-hidden />
              <input name="q" type="search" aria-label="Search jobs" placeholder="What job are you after?" className="min-w-0 flex-1 bg-transparent text-base font-semibold text-[#12193a] outline-none placeholder:text-[#6b759c]" />
              <button type="submit" className="h-9 shrink-0 rounded-full bg-[#12193a] px-4 sm:h-11 sm:px-5 text-sm font-black text-white transition-transform active:scale-95">
                Search
              </button>
            </form>
            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                ["Remote", "/discover?work=remote"],
                ["Freelance", "/discover?type=freelance"],
                ["Visa sponsorship", "/discover?sponsorship=1"],
                ["Posted this week", "/discover?posted=7"],
                ] as const
              ).map(([label, href]) => (
                <Link key={label} href={href} className="rounded-full bg-white/20 px-3.5 py-2 text-sm font-extrabold transition-colors hover:bg-white/30">
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Best match today */}
        <section aria-labelledby="best-match" className="relative overflow-hidden rounded-[2rem] bg-surface p-6 shadow-[0_20px_40px_-28px_rgb(47_95_214/0.7)] sm:p-7 lg:col-span-6">
          <div aria-hidden className="absolute -bottom-12 -right-12 size-40 rounded-full bg-canvas" />
          {best ? (
            <div className="relative">
              <div className="flex items-center gap-4 sm:gap-6">
                <MatchRing score={best.match.score ?? 0} size={96} />
                <div className="min-w-0">
                  <p id="best-match" className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-black text-white">
                    ★ Best match today
                  </p>
                  <h2 className="mt-2 text-lg font-black leading-tight sm:text-2xl">
                    <Link href={`/discover/${best.id}`} className="hover:text-brand-700">
                      {best.title}
                    </Link>
                  </h2>
                  <p className="mt-1 text-sm font-bold text-ink-soft">{[best.organisation_name, best.location_text, payFor(best)].filter(Boolean).join(" · ")}</p>
                  {best.liveness_result === "open" || best.source_key === "worksphere" ? (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-extrabold text-success-600">
                      <span className="size-2 rounded-full bg-success-600" aria-hidden />
                      {best.source_key === "worksphere" ? "Apply right here on Worksphere" : "Checked open today"}
                    </p>
                  ) : null}
                </div>
              </div>
              {fits.length ? (
                <ul className="mt-4 flex flex-wrap gap-2" aria-label="Why it fits you">
                  {fits.map((f) => (
                    <li key={f.key} className="rounded-full bg-brand-50 px-3 py-1.5 text-xs font-extrabold text-brand-700">
                      ✓ {f.label}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Link href={`/discover/${best.id}`} className={buttonVariants({ size: "lg" })}>
                  See it and apply
                </Link>
                <SaveButton opportunityId={best.id} initialSaved={best.saved} withLabel />
              </div>
            </div>
          ) : (
            <div className="relative flex h-full flex-col justify-center gap-3">
              <p id="best-match" className="inline-flex w-fit items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-black text-white">
                ★ Best match today
              </p>
              <h2 className="text-xl font-black">Tell us what you&apos;re after</h2>
              <p className="text-sm text-ink-soft">Add your skills and the roles you want, and your best match will show up here each day.</p>
              <div className="flex flex-wrap gap-2">
                <Link href="/profile" className={buttonVariants()}>Update my profile</Link>
                <Link href="/discover" className={buttonVariants({ variant: "secondary" })}>
                  <Compass aria-hidden /> Browse jobs
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Numbers */}
        <section aria-label="Your numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-12 lg:gap-5">
          {stats.map((s) => (
            <Link
              key={s.label}
              href={s.href}
              className={cn("flex items-center gap-3 rounded-3xl px-5 py-4 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] transition-transform duration-200 hover:-translate-y-0.5", s.tone)}
            >
              <span className={cn("text-2xl font-black tabular-nums sm:text-3xl", s.num)}>
                <CountUp value={s.value} />
              </span>
              <span className={cn("text-sm font-extrabold leading-tight", s.text)}>{s.label}</span>
            </Link>
          ))}
        </section>

        {/* More matches */}
        <section aria-labelledby="more-matches" className="lg:col-span-8">
          <div className="mb-3 flex items-baseline justify-between px-1">
            <h2 id="more-matches" className="text-lg font-black sm:text-xl">More matches for you</h2>
            <Link href="/discover" className="text-sm font-black text-brand-700 hover:underline">
              See all
            </Link>
          </div>
          {more.length ? (
            <ul className="grid gap-3 sm:grid-cols-3">
              {more.map((r, i) => (
                <li key={r.id} className="animate-rise-in" style={{ animationDelay: `${i * 60}ms` }}>
                  <Link
                    href={`/discover/${r.id}`}
                    className="flex h-full items-center gap-3 rounded-3xl bg-surface p-4 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] transition-transform duration-200 hover:-translate-y-0.5 sm:flex-col sm:items-start"
                  >
                    <JobInitial name={r.organisation_name ?? r.title} i={i} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-black">{r.title}</p>
                      <p className="truncate text-sm font-bold text-ink-soft">{[r.organisation_name, payFor(r)].filter(Boolean).join(" · ")}</p>
                    </div>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-black", (r.match.score ?? 0) >= 80 ? "bg-success-50 text-success-900" : "bg-sun text-sun-ink")}>
                      {r.match.score}%
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-3xl bg-surface p-6 text-sm text-ink-soft">
              More matches will show here as new jobs come in.{" "}
              <Link href="/discover" className="font-extrabold text-brand-700 hover:underline">
                Browse everything
              </Link>
            </div>
          )}
        </section>

        {/* Up next */}
        <section aria-labelledby="up-next" className="rounded-[2rem] bg-night p-5 text-white lg:col-span-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="up-next" className="text-lg font-black">Up next</h2>
            <Link href="/reminders" className="text-sm font-extrabold text-night-soft hover:text-white">
              All
            </Link>
          </div>
          {reminders.data?.length ? (
            <ul className="space-y-2.5">
              {reminders.data.map((r, i) => (
                <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
                  {dayBadge(r.due_at, i)}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black">{r.title}</p>
                    <p className="text-xs font-bold text-night-soft">
                      <LocalTime iso={r.due_at} />
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-night-soft">
              Nothing coming up. Interviews, deadlines and follow-ups you add show here.{" "}
              <Link href="/reminders" className="font-extrabold text-white underline">
                Add one
              </Link>
            </p>
          )}
        </section>

        {/* Goal, tools and a tip (quick), then jobs that load in after the top of the page. */}
        <Suspense fallback={null}>
          <WeekAndTools userId={user.id} />
        </Suspense>
        <Suspense fallback={<HomeMoreSkeleton />}>
          <HomeMore userId={user.id} />
        </Suspense>

        {/* Profile strength, only until it's complete */}
        {completion.percent < 100 ? (
          <section aria-labelledby="profile-strength" className="flex flex-wrap items-center gap-4 rounded-3xl bg-surface p-5 lg:col-span-12">
            <div className="min-w-0 flex-1">
              <h2 id="profile-strength" className="font-black">
                Your profile is {completion.percent}% done
              </h2>
              <p className="text-sm text-ink-soft">
                {completion.missing
                  .slice(0, 3)
                  .map((m) => m.label)
                  .join(", ")}
                {completion.missing.length ? " would sharpen your matches." : ""}
              </p>
              <div className="mt-2 h-2.5 max-w-md overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={completion.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${completion.percent}%` }} />
              </div>
            </div>
            <Link href="/profile" className={buttonVariants({ variant: "secondary" })}>
              Finish my profile
            </Link>
          </section>
        ) : null}
      </div>
    </>
  );
}
