import Link from "next/link";
import type { ReactNode } from "react";
import { Compass, Search, ArrowRight } from "lucide-react";
import { SaveButton } from "@/components/discover/save-button";
import { SearchingRefresh } from "./searching-refresh";
import { SearchSuggest } from "@/components/discover/search-suggest";
import { payFor } from "@/components/discover/opportunity-card";
import { CountUp } from "@/components/motion/count-up";
import { LocalTime } from "@/components/motion/local-time";
import { MatchRing } from "@/components/overview/match-ring";
import { InstallBanner } from "@/components/pwa/app-controls";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ScoredRow } from "@/server/discovery";

export type HomeData = {
  firstName: string | null;
  greeting: string;
  matches: ScoredRow[];
  counts: { saved: number; active: number; interviews: number; offers: number };
  reminders: { id: string; title: string; due_at: string }[];
  completion: { percent: number; missing: { key: string; label: string }[] };
  /** The roles they're after (target titles and headline). */
  roles?: string[];
  /** True while a fresh search of the job sites runs for them. */
  searching?: boolean;
};

const TINTS = [
  "bg-brand-100 text-brand-700",
  "bg-success-50 text-success-900",
  "bg-danger-50 text-danger-900",
  "bg-sun text-sun-ink",
];


function joinRoles(roles: string[]): string {
  const r = roles.slice(0, 2);
  return r.length === 2 ? `${r[0]} and ${r[1]}` : r[0]!;
}

function JobInitial({ name, i, className }: { name: string | null; i: number; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-2xl text-base font-black sm:size-12 sm:text-lg", TINTS[i % TINTS.length], className)}>
      {(name ?? "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** How Home looks, from its data (kept apart so every screen size can be tested). */
export function HomeView({ data, below, top }: { data: HomeData; below?: ReactNode; top?: ReactNode }) {
  const { firstName, matches, completion } = data;
  const best = matches[0] ?? null;
  const more = matches.slice(1, 4);
  const stats = [
    { label: "Saved jobs", value: data.counts.saved, href: "/saved", tone: "bg-surface", num: "text-brand-600", text: "text-ink-soft" },
    { label: "Applied", value: data.counts.active, href: "/applications", tone: "bg-surface", num: "text-brand-600", text: "text-ink-soft" },
    { label: "Interviews", value: data.counts.interviews, href: "/applications", tone: "bg-sun", num: "text-sun-ink", text: "text-sun-ink" },
    { label: "Offers waiting", value: data.counts.offers, href: "/applications", tone: "bg-success-50", num: "text-success-900", text: "text-success-900" },
  ];
  const open = best && (best.liveness_result === "open" || best.source_key === "worksphere") ? (
    <>
      <span className="size-2 shrink-0 rounded-full bg-success-600" aria-hidden />
      {best.source_key === "worksphere" ? "Apply right here on Worksphere" : "Checked open today"}
    </>
  ) : null;
  const details = best ? (
    <>
      <h2 className="line-clamp-3 text-base font-black leading-snug sm:mt-2 sm:text-2xl">
        <Link href={`/discover/${best.id}`} className="hover:text-brand-700">
          {best.title}
        </Link>
      </h2>
      <p className="mt-1 line-clamp-2 text-sm font-bold text-ink-soft">{[best.organisation_name, best.city ?? best.location_text, payFor(best)].filter(Boolean).join(" · ")}</p>
      {open ? <p className="mt-2 hidden items-center gap-1.5 text-xs font-extrabold text-success-600 sm:flex">{open}</p> : null}
    </>
  ) : null;
  const fits = best?.match.factors.filter((f) => f.status === "match").slice(0, 3) ?? [];
  // For a top pick that isn't a best match: which of the four boxes don't tick yet.
  const notYet = best && !best.best
    ? best.match.factors.filter((f) => ["skills", "title", "arrangement", "location"].includes(f.key) && f.status !== "match").map((f) => f.label.toLowerCase())
    : [];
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        {top}
        {/* Welcome and search */}
        <section className="relative z-20 rounded-[1.75rem] bg-brand-600 p-5 text-white sm:rounded-[2rem] sm:p-8 lg:col-span-6">
          {/* Circles are clipped to the card; the search suggestions aren't. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
            <div className="absolute -right-10 -top-10 size-36 rounded-full bg-brand-500 sm:-right-12 sm:-top-12 sm:size-56" />
            <div className="absolute -bottom-20 right-16 hidden size-44 rounded-full bg-brand-700 sm:block" />
          </div>
          <div className="relative">
            <p className="text-xs font-extrabold text-white/85 sm:text-sm">
              {data.greeting}
              {firstName ? `, ${firstName}` : ""}
            </p>
            <h1 className="mt-0.5 text-xl font-black leading-tight sm:mt-1 sm:text-4xl">Let&apos;s land this one.</h1>
            <form action="/discover" method="get" role="search" className="mt-3 flex h-11 w-full max-w-lg items-center gap-2 rounded-full bg-white pl-3.5 pr-1 text-[#12193a] sm:mt-5 sm:h-14 sm:pl-5 sm:pr-1.5">
              <Search className="size-4 shrink-0 text-[#56608a] sm:size-5" aria-hidden />
              <SearchSuggest
                ariaLabel="Search jobs"
                placeholder="What job are you after?"
                roles={data.roles ?? []}
                icon={false}
                className="min-w-0 flex-1"
                inputClassName="w-full bg-transparent text-base font-semibold text-[#12193a] outline-none placeholder:text-[0.8125rem] placeholder:font-semibold placeholder:text-[#6b759c] sm:placeholder:text-base"
              />
              <button type="submit" aria-label="Search" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#12193a] text-sm font-black text-white transition-transform active:scale-95 sm:h-11 sm:w-auto sm:px-5">
                <ArrowRight className="size-4 sm:hidden" aria-hidden />
                <span className="hidden sm:inline">Search</span>
              </button>
            </form>
            <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:mt-4 sm:flex-wrap sm:overflow-visible sm:px-0">
              {(
                [
                ["Remote", "/discover?work=remote"],
                ["Freelance", "/discover?type=freelance"],
                ["Visa sponsorship", "/discover?sponsorship=1"],
                ["Posted this week", "/discover?posted=7"],
                ] as const
              ).map(([label, href]) => (
                <Link key={label} href={href} className="shrink-0 whitespace-nowrap rounded-full bg-white/20 px-3 py-1.5 text-xs font-extrabold transition-colors hover:bg-white/30 sm:px-3.5 sm:py-2 sm:text-sm">
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Best match today */}
        <section aria-labelledby="best-match" className="relative overflow-hidden rounded-[1.75rem] bg-surface p-5 shadow-[0_20px_40px_-28px_rgb(47_95_214/0.7)] sm:rounded-[2rem] sm:p-7 lg:col-span-6">
          <div aria-hidden className="absolute -bottom-12 -right-12 size-40 rounded-full bg-canvas" />
          {best ? (
            <div className="relative">
              {/* Phones: ring and badge on one row, then the title across the full width.
                  Bigger screens: ring beside the details. */}
              <div className="flex items-center gap-4 sm:gap-6">
                <span className="sm:hidden">
                  <MatchRing score={best.match.score ?? 0} size={68} />
                </span>
                <span className="hidden sm:block">
                  <MatchRing score={best.match.score ?? 0} size={92} />
                </span>
                <div className="min-w-0 flex-1">
                  {best.best ? (
                    <p id="best-match" className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-black text-white">
                      ★ Best match today
                    </p>
                  ) : (
                    <p id="best-match" className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs font-black text-ink">
                      Top pick for your roles today
                    </p>
                  )}
                  {open ? <p className="mt-2 flex items-center gap-1.5 text-xs font-extrabold text-success-600 sm:hidden">{open}</p> : null}
                  <div className="hidden sm:block">{details}</div>
                </div>
              </div>
              <div className="mt-3 sm:hidden">{details}</div>
              {notYet.length ? (
                <p className="mt-3 text-sm text-ink-soft">
                  Not a best match yet: {notYet.join(" and ")} {notYet.length === 1 ? "doesn't" : "don't"} fully tick. Open it to see what&apos;s missing.
                </p>
              ) : null}
              {fits.length ? (
                <ul className="mt-4 flex flex-wrap gap-2" aria-label="Why it fits you">
                  {fits.map((f) => (
                    <li key={f.key} className="max-w-full truncate rounded-full bg-brand-50 px-3 py-1.5 text-xs font-extrabold text-brand-700">
                      ✓ {f.label}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Link href={`/discover/${best.id}`} className={buttonVariants({ size: "lg", className: "flex-1 sm:flex-none" })}>
                  See it and apply
                </Link>
                <SaveButton opportunityId={best.id} initialSaved={best.saved} withLabel />
              </div>
            </div>
          ) : data.roles?.length ? (
            <div className="relative flex h-full flex-col justify-center gap-3">
              <p id="best-match" className="inline-flex w-fit items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-black text-white">
                ★ Best match today
              </p>
              <h2 className="text-base font-black sm:text-xl">Finding {joinRoles(data.roles)} jobs for you</h2>
              <p className="text-sm text-ink-soft">
                {data.searching
                  ? "We're searching the job sites for your roles now and checking each job is still open. Your best match will appear here in a minute or two."
                  : "No open job for your roles was posted in the last week. We search the job sites for you every day, so check back soon, or add more roles to your profile."}
              </p>
              {data.searching ? <SearchingRefresh /> : null}
              <div className="flex flex-wrap gap-2">
                <Link href={`/discover?q=${encodeURIComponent(data.roles[0]!)}`} className={buttonVariants()}>
                  <Compass aria-hidden /> Search Discover
                </Link>
                <Link href="/profile" className={buttonVariants({ variant: "secondary" })}>Edit my roles</Link>
              </div>
            </div>
          ) : (
            <div className="relative flex h-full flex-col justify-center gap-3">
              <p id="best-match" className="inline-flex w-fit items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-black text-white">
                ★ Best match today
              </p>
              <h2 className="text-base font-black sm:text-xl">Tell us what you&apos;re after</h2>
              <p className="text-sm text-ink-soft">Add your skills and the roles you want, and your best match will show up here each day.</p>
              <div className="flex flex-wrap gap-2">
                <Link href="/profile/import" className={buttonVariants()}>Fill from my CV</Link>
                <Link href="/profile" className={buttonVariants({ variant: "secondary" })}>Update my profile</Link>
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
              className={cn("flex items-center gap-3 rounded-3xl px-4 py-3 sm:px-5 sm:py-4 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] transition-transform duration-200 hover:-translate-y-0.5", s.tone)}
            >
              <span className={cn("text-xl font-black tabular-nums sm:text-3xl", s.num)}>
                <CountUp value={s.value} />
              </span>
              <span className={cn("text-sm font-extrabold leading-tight", s.text)}>{s.label}</span>
            </Link>
          ))}
        </section>

        {/* More matches */}
        <section aria-labelledby="more-matches" className="lg:col-span-8">
          <div className="mb-3 flex items-baseline justify-between px-1">
            <h2 id="more-matches" className="text-base font-black sm:text-xl">More matches for you</h2>
            <Link href="/discover" className="text-sm font-black text-brand-700 hover:underline">
              See all
            </Link>
          </div>
          {more.length ? (
            <ul className="grid gap-3 sm:grid-cols-3">
              {more.map((r, i) => (
                <li key={r.id} className="min-w-0 animate-rise-in" style={{ animationDelay: `${i * 60}ms` }}>
                  <Link
                    href={`/discover/${r.id}`}
                    className="flex h-full items-center gap-3 rounded-3xl bg-surface p-4 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] transition-transform duration-200 hover:-translate-y-0.5 sm:flex-col sm:items-start"
                  >
                    <JobInitial name={r.organisation_name ?? r.title} i={i} />
                    <div className="min-w-0 flex-1 sm:w-full">
                      <p className="line-clamp-2 break-words font-black leading-snug" title={r.title}>
                        {r.title}
                      </p>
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
            <h2 id="up-next" className="text-base font-black sm:text-lg">Up next</h2>
            <Link href="/reminders" className="text-sm font-extrabold text-night-soft hover:text-white">
              All
            </Link>
          </div>
          {data.reminders.length ? (
            <ul className="space-y-2.5">
              {data.reminders.map((r, i) => (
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

        {below}

        {/* Profile strength, only until it's complete */}
        {completion.percent < 100 ? (
          <section aria-labelledby="profile-strength" className="flex flex-col gap-4 rounded-3xl bg-surface p-5 sm:flex-row sm:items-center lg:col-span-12">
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
            <Link href="/profile/import" className={buttonVariants({ className: "w-full sm:w-auto" })}>
              Fill from my CV
            </Link>
            <Link href="/profile" className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}>
              Finish my profile
            </Link>
          </section>
        ) : null}
      </div>
    </>
  );
}
