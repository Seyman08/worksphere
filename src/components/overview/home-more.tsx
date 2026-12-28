import Link from "next/link";
import { BellPlus, CalendarClock, FileUp, Lightbulb, Megaphone, PackageCheck } from "lucide-react";
import { payFor } from "@/components/discover/opportunity-card";
import { CountUp } from "@/components/motion/count-up";
import { parseDiscoverParams } from "@/lib/discovery-params";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { searchOpportunities, type ScoredRow } from "@/server/discovery";

const WEEKLY_GOAL = 5;
const TINTS = ["bg-brand-100 text-brand-700", "bg-success-50 text-success-900", "bg-danger-50 text-danger-900", "bg-sun text-sun-ink"];

const TIPS = [
  "Apply within 3 days of a job being posted: early applicants hear back far more often.",
  "Mirror two or three words from the job title in your CV headline for that application.",
  "A short follow-up a week after applying is normal and often gets a reply.",
  "Freelance proposals that start with the client's problem (not your bio) win more work.",
  "Keep one master CV and tailor a copy for each role. Worksphere keeps every version.",
  "Save jobs you're unsure about: you'll get a reminder before they close.",
  "Recruiters skim. Put your strongest result in the first line of each job on your CV.",
];

function Initial({ name, i }: { name: string | null; i: number }) {
  return (
    <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-2xl text-base font-black", TINTS[i % TINTS.length])}>
      {(name ?? "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

function SectionHead({ id, title, href, link = "See all" }: { id: string; title: string; href: string; link?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between px-1">
      <h2 id={id} className="text-base font-black sm:text-xl">{title}</h2>
      <Link href={href} className="text-sm font-black text-brand-700 hover:underline">
        {link}
      </Link>
    </div>
  );
}

/** The goal ring and quick tools: shown at once (cheap to load). */
export async function WeekAndTools({ userId }: { userId: string }) {
  const supabase = await createClient();
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const { count } = await supabase
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("deleted_at", null)
    .or(`applied_at.gte.${monday.toISOString()},proposal_submitted_at.gte.${monday.toISOString()}`);
  return <WeekAndToolsView done={count ?? 0} day={Math.floor(new Date().getTime() / 86_400_000)} />;
}

export function WeekAndToolsView({ done, day }: { done: number; day: number }) {
  const pct = Math.min(100, Math.round((done / WEEKLY_GOAL) * 100));
  const tip = TIPS[day % TIPS.length]!;
  const tools = [
    { label: "Today's Apply Pack", href: "/apply-pack", icon: PackageCheck, tint: "bg-brand-100 text-brand-700" },
    { label: "Upload a CV", href: "/documents", icon: FileUp, tint: "bg-success-50 text-success-900" },
    { label: "Set a job alert", href: "/alerts", icon: BellPlus, tint: "bg-sun text-sun-ink" },
    { label: "Post a job", href: "/hiring/new", icon: Megaphone, tint: "bg-danger-50 text-danger-900" },
  ];
  return (
    <>
      <section aria-labelledby="week-goal" className="flex items-center gap-5 rounded-[2rem] bg-surface p-5 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] lg:col-span-5">
        <div
          role="img"
          aria-label={`${done} of ${WEEKLY_GOAL} applications this week`}
          className="flex size-24 shrink-0 items-center justify-center rounded-full"
          style={{ background: `conic-gradient(var(--color-success-600) 0 ${pct}%, var(--color-muted) ${pct}% 100%)` }}
        >
          <div className="flex size-[4.6rem] flex-col items-center justify-center rounded-full bg-surface leading-none">
            <span className="text-xl font-black tabular-nums sm:text-2xl">
              <CountUp value={done} />
              <span className="text-sm text-ink-faint">/{WEEKLY_GOAL}</span>
            </span>
          </div>
        </div>
        <div className="min-w-0">
          <h2 id="week-goal" className="font-black">This week&apos;s goal</h2>
          <p className="mt-1 text-sm text-ink-soft">
            {done >= WEEKLY_GOAL
              ? "Goal smashed. Anything more this week is a bonus."
              : done === 0
                ? `Send ${WEEKLY_GOAL} applications this week. Your best match is a good start.`
                : `${WEEKLY_GOAL - done} more to hit ${WEEKLY_GOAL} this week. Keep going.`}
          </p>
          <Link href="/apply-pack" className="mt-2 inline-block text-sm font-black text-brand-700 hover:underline">
            Open today&apos;s Apply Pack
          </Link>
        </div>
      </section>

      <section aria-labelledby="quick-tools" className="lg:col-span-7">
        <h2 id="quick-tools" className="sr-only">Quick tools</h2>
        <ul className="grid h-full grid-cols-2 gap-3 sm:grid-cols-4">
          {tools.map(({ label, href, icon: Icon, tint }) => (
            <li key={href}>
              <Link
                href={href}
                className="flex h-full flex-col justify-between gap-3 rounded-3xl bg-surface p-4 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.97]"
              >
                <span className={cn("flex size-11 items-center justify-center rounded-2xl", tint)}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-black leading-tight">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <aside aria-label="Tip of the day" className="flex items-start gap-3 rounded-3xl bg-brand-50 p-4 text-brand-900 lg:col-span-12">
        <Lightbulb className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p className="text-sm font-bold">
          <span className="font-black">Tip of the day: </span>
          {tip}
        </p>
      </aside>
    </>
  );
}

function JobCard({ r, i }: { r: ScoredRow; i: number }) {
  return (
    <Link
      href={`/discover/${r.id}`}
      className="flex h-full flex-col gap-3 rounded-3xl bg-surface p-4 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] transition-transform duration-200 hover:-translate-y-0.5"
    >
      <div className="flex items-start justify-between gap-2">
        <Initial name={r.organisation_name ?? r.title} i={i} />
        {r.match.score !== null ? (
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-black", r.match.score >= 80 ? "bg-success-50 text-success-900" : "bg-sun text-sun-ink")}>{r.match.score}%</span>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="line-clamp-2 font-black leading-snug">{r.title}</p>
        <p className="mt-0.5 truncate text-sm font-bold text-ink-soft">{r.organisation_name ?? "Employer not named"}</p>
      </div>
      <p className="mt-auto truncate text-sm font-black">{payFor(r) ?? r.location_text ?? "See details"}</p>
    </Link>
  );
}

/** Fresh jobs, freelance work and saved deadlines: streamed in after the top of Home. */
export async function HomeMore({ userId }: { userId: string }) {
  const supabase = await createClient();
  const [fresh, gigs, closing] = await Promise.all([
    searchOpportunities(userId, parseDiscoverParams({ sort: "newest", posted: "7" }))
      .then((r) => r.rows.slice(0, 8))
      .catch(() => [] as ScoredRow[]),
    searchOpportunities(userId, parseDiscoverParams({ type: ["freelance", "gig", "consulting"], posted: "14" }))
      .then((r) => r.rows.slice(0, 4))
      .catch(() => [] as ScoredRow[]),
    supabase
      .from("saved_opportunities")
      .select("id, opportunity:opportunities!inner(id, title, organisation_name, deadline_at, status)")
      .eq("user_id", userId)
      .gte("opportunity.deadline_at", new Date().toISOString())
      .eq("opportunity.status", "active")
      .order("deadline_at", { referencedTable: "opportunity", ascending: true })
      .limit(20)
      .then((r) => r.data ?? []),
  ]);
  const soon = closing
    .map((s) => (Array.isArray(s.opportunity) ? s.opportunity[0] : s.opportunity) as { id: string; title: string; organisation_name: string | null; deadline_at: string } | null)
    .filter((o): o is { id: string; title: string; organisation_name: string | null; deadline_at: string } => Boolean(o?.deadline_at))
    .sort((a, b) => a.deadline_at.localeCompare(b.deadline_at))
    .slice(0, 3);

  return <HomeMoreView fresh={fresh} gigs={gigs} soon={soon} />;
}

type Soon = { id: string; title: string; organisation_name: string | null; deadline_at: string };

export function HomeMoreView({ fresh, gigs, soon }: { fresh: ScoredRow[]; gigs: ScoredRow[]; soon: Soon[] }) {
  return (
    <>
      {fresh.length ? (
        <section aria-labelledby="fresh" className="lg:col-span-12">
          <SectionHead id="fresh" title="Fresh this week" href="/discover?sort=newest&posted=7" />
          {/* Swipe sideways on a phone; a grid on bigger screens. */}
          <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
            {fresh.map((r, i) => (
              <li key={r.id} className="w-[70%] shrink-0 snap-start sm:w-auto">
                <JobCard r={r} i={i} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="gigs" className="lg:col-span-8">
        <SectionHead id="gigs" title="Freelance for you" href="/discover?type=freelance&type=gig&type=consulting" />
        {gigs.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {gigs.map((r, i) => (
              <li key={r.id}>
                <JobCard r={r} i={i + 1} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-3xl bg-surface p-5 text-sm text-ink-soft">
            No freelance projects right now. Add your skills to your profile, or{" "}
            <Link href="/discover" className="font-black text-brand-700 hover:underline">
              browse freelance marketplaces
            </Link>
            .
          </div>
        )}
      </section>

      <section aria-labelledby="closing" className="rounded-[2rem] bg-surface p-5 shadow-[0_12px_26px_-22px_rgb(47_95_214/0.6)] lg:col-span-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="closing" className="text-base font-black sm:text-lg">Saved, closing soon</h2>
          <Link href="/saved" className="text-sm font-black text-brand-700 hover:underline">
            Saved
          </Link>
        </div>
        {soon.length ? (
          <ul className="space-y-2.5">
            {soon.map((o) => (
              <li key={o.id}>
                <Link href={`/discover/${o.id}`} className="flex items-center gap-3 rounded-2xl bg-canvas p-3 hover:bg-muted">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger-50 text-danger-900">
                    <CalendarClock className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-black">{o.title}</span>
                    <span className="block truncate text-xs font-bold text-ink-soft">Closes {formatDate(o.deadline_at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">None of your saved jobs close soon. Save jobs with a closing date and they&apos;ll show here.</p>
        )}
      </section>
    </>
  );
}

export function HomeMoreSkeleton() {
  return (
    <div className="space-y-3 lg:col-span-12" aria-busy="true" aria-label="Loading more for you">
      <div className="skeleton h-6 w-44 rounded-full" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-40 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
