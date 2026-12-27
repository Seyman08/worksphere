import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, MapPin } from "lucide-react";
import { Logo } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import { relativeDate } from "@/lib/format";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { FollowButton } from "./follow-button";
import { QuestionsPanel, ReplyScore } from "@/components/trust/trust-panels";
import { QuestionsForm, ReferralAsk } from "@/components/trust/trust-forms";
import { interviewQuestionsFor, referralCount, replyStatsOf, type SharedQuestion } from "@/server/trust/load";

export const revalidate = 1800;
type Job = { id: string; title: string; organisation_name: string | null; location_text: string | null; arrangement: string; category: string; published_at: string | null; discovered_at: string };
const ARRANGEMENT: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site", unspecified: "" };

async function load(raw: string) {
  const name = decodeURIComponent(raw).trim().slice(0, 200);
  if (!name) return null;
  const admin = createAdminClient();
  const { data: key } = await admin.rpc("company_key", { p_name: name });
  if (!key) return null;
  const { data } = await admin.rpc("company_jobs", { p_key: key as string, p_limit: 100 });
  const jobs = (data ?? []) as Job[];
  return { name: jobs[0]?.organisation_name ?? name, key: key as string, jobs };
}

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const c = await load((await params).name);
  if (!c) return { title: "Company not found", robots: { index: false } };
  return {
    title: `Jobs at ${c.name}`,
    description: `${c.jobs.length} open job${c.jobs.length === 1 ? "" : "s"} at ${c.name}, checked to be still open. Follow ${c.name} on Worksphere to hear about new ones.`,
    alternates: { canonical: `${publicEnv.siteUrl}/companies/${encodeURIComponent(c.name)}` },
    robots: c.jobs.length ? undefined : { index: false },
  };
}

export default async function CompanyPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const [c, user] = await Promise.all([load(name), getCurrentUser()]);
  if (!c) notFound();
  let following = false;
  let questions: SharedQuestion[] = [];
  let referrers = 0;
  const replyP = replyStatsOf(c.name);
  if (user) {
    const supabase = await createClient();
    const [{ data }, q, r] = await Promise.all([
      supabase.from("company_follows").select("company_key").eq("user_id", user.id).eq("company_key", c.key).maybeSingle(),
      interviewQuestionsFor(supabase, c.name, 20).catch(() => []),
      referralCount(supabase, c.name).catch(() => 0),
    ]);
    following = Boolean(data);
    questions = q;
    referrers = r;
  }
  const reply = await replyP;
  const remote = c.jobs.filter((j) => j.arrangement === "remote").length;
  const newest = c.jobs[0];

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Logo href="/" />
        {user ? (
          <Link href="/overview" className={buttonVariants({ variant: "secondary", size: "sm" })}>My Home</Link>
        ) : (
          <Link href="/signup" className={buttonVariants({ size: "sm" })}>Join free</Link>
        )}
      </header>
      <main className="mx-auto max-w-4xl space-y-5 px-4 pb-16 sm:px-6">
        <section className="rounded-[1.75rem] bg-surface p-5 sm:p-8">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-100 text-xl font-black text-brand-700 sm:size-14" aria-hidden>
              {c.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-black leading-tight sm:text-3xl">{c.name}</h1>
              <p className="mt-1 text-sm font-bold text-ink-soft">
                {c.jobs.length ? `${c.jobs.length} open job${c.jobs.length === 1 ? "" : "s"}${remote ? `, ${remote} remote` : ""}` : "No open jobs right now"}
                {newest ? ` · newest ${relativeDate(newest.published_at ?? newest.discovered_at)?.toLowerCase()}` : ""}
              </p>
            </div>
          </div>
          <div className="mt-4">
            {user ? (
              <FollowButton name={c.name} following={following} />
            ) : (
              <Link href={`/login?next=${encodeURIComponent(`/companies/${encodeURIComponent(c.name)}`)}`} className={buttonVariants({ variant: "secondary" })}>
                Sign in to follow
              </Link>
            )}
          </div>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <ReplyScore stats={reply} company={c.name} showEmpty />
          {user ? (
            referrers ? (
              <ReferralAsk company={c.name} count={referrers} jobTitle={c.jobs[0]?.title ?? "a role"} myName={user.fullName ?? ""} />
            ) : (
              <div className="rounded-[1.5rem] border border-line bg-surface p-5 text-sm">
                <p className="font-black">Work at {c.name}?</p>
                <p className="mt-1 text-ink-soft">Offer referrals and help someone get in. You choose who to accept.</p>
                <Link href="/referrals" className="mt-2 inline-block font-bold text-brand-700 underline underline-offset-2 dark:text-brand-300">
                  Offer referrals
                </Link>
              </div>
            )
          ) : null}
        </div>

        {user ? (
          <section className="space-y-3">
            <QuestionsPanel items={questions} company={c.name} practiceHref="/interview-coach" limit={20} />
            <div className="rounded-[1.5rem] border border-line bg-surface p-5">
              <p className="text-sm font-black">Interviewed at {c.name}?</p>
              <p className="mb-3 mt-1 text-sm text-ink-soft">Share the questions you were asked. It helps the next person prepare.</p>
              <QuestionsForm company={c.name} role="" compact />
            </div>
          </section>
        ) : (
          <p className="text-sm text-ink-soft">
            <Link href={`/login?next=${encodeURIComponent(`/companies/${encodeURIComponent(c.name)}`)}`} className="font-bold text-brand-700 underline underline-offset-2 dark:text-brand-300">
              Sign in
            </Link>{" "}
            to see interview questions members were asked at {c.name}, and to ask for a referral.
          </p>
        )}

        <section aria-label={`Open jobs at ${c.name}`} className="space-y-3">
          {c.jobs.length ? (
            c.jobs.map((j) => (
              <Link key={j.id} href={user ? `/discover/${j.id}` : `/jobs/${j.id}`} className="block rounded-3xl bg-surface p-4 transition-transform hover:-translate-y-0.5 sm:p-5">
                <p className="font-black">{j.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-ink-soft">
                  {j.location_text || ARRANGEMENT[j.arrangement] ? (
                    <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{[j.location_text, ARRANGEMENT[j.arrangement]].filter(Boolean).join(" · ")}</span>
                  ) : null}
                  <span>{relativeDate(j.published_at ?? j.discovered_at)}</span>
                </p>
              </Link>
            ))
          ) : (
            <div className="rounded-3xl bg-surface p-6 text-center">
              <Building2 className="mx-auto size-8 text-ink-faint" aria-hidden />
              <p className="mt-2 font-bold">{c.name} has no open jobs on Worksphere right now.</p>
              <p className="text-sm text-ink-soft">Follow them and we&apos;ll tell you when they post one.</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
