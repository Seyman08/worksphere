import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, Building2, Check, FileText, KanbanSquare, Megaphone, Send, Smartphone } from "lucide-react";
import { Logo, PRODUCT_NAME } from "@/components/brand";
import { MatchRing } from "@/components/overview/match-ring";
import { buttonVariants } from "@/components/ui/button";
import { SiteFooter } from "@/components/marketing/site-header";
import { getCurrentUser } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import { planByKey } from "@/lib/plans";
import { PRICES, formatPrice, type Currency } from "@/lib/pricing";
import { visitorCurrency } from "@/server/location";

export const metadata: Metadata = {
  title: { absolute: `${PRODUCT_NAME}: find jobs that are still open` },
  description: "Worksphere checks every job is still open, shows your best match each day, and gets your CV ready for it in one click. Jobs, freelance work and internships. Free.",
  openGraph: {
    title: `${PRODUCT_NAME}: find jobs that are still open`,
    description: "Every job checked open. Your best match every day. A CV ready for it in one click. Free.",
    url: publicEnv.siteUrl,
    type: "website",
  },
};

const DIFFERENCES = [
  {
    title: "No dead links",
    text: "Every job is checked before you see it: the company's own board listed it in the last two days, or we opened the page and confirmed it's still open. Closed jobs come off.",
  },
  {
    title: "Your best match, every day",
    text: "Upload your CV once. We search the job sites for your roles and rank every open job against your skills, experience and the way you want to work.",
  },
  {
    title: "Ready to apply in a minute",
    text: "One click writes a CV, cover letter or interview prep for that job, using only what's really in your profile. Nothing invented, nothing sent without you.",
  },
];

const STEPS = [
  { title: "Upload your CV", text: "We read your roles, skills, jobs and education, and fill in your profile for you." },
  { title: "See your matches", text: "Your best match is waiting on Home, with more like it, and alerts when new ones appear." },
  { title: "Apply and keep track", text: "Your tracker remembers everything, and reminds you to follow up if you hear nothing back." },
];

const EXTRAS = [
  { icon: KanbanSquare, text: "A tracker for every application and freelance proposal" },
  { icon: Send, text: "Job alerts in Telegram with Pro and Premium" },
  { icon: Building2, text: "Follow companies and hear about their new jobs" },
  { icon: BellRing, text: "Pick up where you left off, on any device" },
  { icon: FileText, text: "All your CVs and letters in one private place" },
  { icon: Smartphone, text: "Install it on your phone like an app" },
];

export default async function LandingPage() {
  const [user, currency] = await Promise.all([getCurrentUser().catch(() => null), visitorCurrency().catch(() => "gbp" as Currency)]);
  const free = planByKey("free");
  const premium = planByKey("premium");
  const premiumLater = formatPrice(PRICES[currency].premium.month, currency);
  const start = user ? { href: "/overview", label: "Go to my Home" } : { href: "/signup", label: "Get started free" };

  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2">
          <Link href="/jobs" className={buttonVariants({ variant: "ghost", size: "sm", className: "hidden min-[480px]:inline-flex" })}>
            Jobs
          </Link>
          {user ? null : (
            <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
          )}
          <Link href={start.href} className={buttonVariants({ size: "sm" })}>
            {user ? "My Home" : "Join free"}
          </Link>
        </nav>
      </header>

      <main>
        {/* Hero: what it does, and the card that shows it. */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-6 sm:px-6 sm:pt-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pb-24">
          <div>
            <h1 className="text-balance text-[2.1rem] font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.6rem]">
              Find jobs that are actually still open.
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-ink-soft sm:text-lg">
              {PRODUCT_NAME} checks every job before you see it, shows your best match each day, and gets your CV ready for it in one click.
              Jobs, freelance work and internships, in Nigeria, across Africa, the UK and remote.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href={start.href} className={buttonVariants({ size: "lg", className: "w-full sm:w-auto" })}>
                {start.label}
              </Link>
              {user ? null : (
                <Link href="/login" className={buttonVariants({ size: "lg", variant: "secondary", className: "w-full sm:w-auto" })}>
                  I have an account
                </Link>
              )}
            </div>
            <p className="mt-4 text-sm font-bold text-ink-soft">
              Free while we&apos;re new. No card needed.{" "}
              <Link href="/jobs" className="text-brand-600 underline underline-offset-4 hover:text-brand-700">
                Or look at open jobs first
              </Link>
            </p>
          </div>

          {/* The product, as it looks on Home. */}
          <div className="relative mx-auto w-full max-w-md" aria-hidden>
            <div className="absolute -right-6 -top-6 size-40 rounded-full bg-sun sm:size-52" />
            <div className="absolute -bottom-8 -left-6 size-32 rounded-full bg-brand-100" />
            <div className="relative space-y-3">
              <div className="rounded-[1.75rem] bg-surface p-5 shadow-[0_30px_60px_-30px_rgb(47_95_214/0.55)] sm:p-6">
                <div className="flex items-center gap-4">
                  <MatchRing score={94} size={84} />
                  <div className="min-w-0">
                    <p className="inline-flex rounded-full bg-brand-600 px-3 py-1 text-xs font-black text-white">★ Best match today</p>
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-extrabold text-success-600">
                      <span className="size-2 rounded-full bg-success-600" /> Checked open today
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-lg font-black leading-snug">Front End Developer (React)</p>
                <p className="text-sm font-bold text-ink-soft">Brightwave Digital · Lagos or remote · ₦650k a month</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {["React", "WordPress", "Remote"].map((t) => (
                    <span key={t} className="rounded-full bg-brand-50 px-3 py-1.5 text-xs font-extrabold text-brand-700">✓ {t}</span>
                  ))}
                </div>
                <div className="mt-4 flex gap-2">
                  <span className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-brand-600 text-sm font-black text-white">Tailor my CV</span>
                  <span className="inline-flex h-10 items-center rounded-full border border-line px-4 text-sm font-bold text-ink-soft">Save</span>
                </div>
              </div>
              <div className="ml-6 rounded-3xl bg-night p-4 text-white shadow-lg sm:ml-10">
                <p className="flex items-center gap-2 text-xs font-extrabold text-white/70">
                  <Send className="size-3.5" /> Telegram · just now
                </p>
                <p className="mt-1 text-sm font-bold">3 new jobs for “WordPress developer”</p>
              </div>
              <div className="mr-6 rounded-3xl bg-sun p-4 text-sun-ink sm:mr-10">
                <p className="text-sm font-black">Did you finish applying at Nova?</p>
                <p className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#12193a] px-3 text-xs font-black text-white">
                  <Check className="size-3.5" /> Yes, I applied
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* What makes it different. */}
        <section className="bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3 md:gap-10 lg:py-20">
            {DIFFERENCES.map((d) => (
              <div key={d.title}>
                <h2 className="text-xl font-black">{d.title}</h2>
                <p className="mt-2 leading-relaxed text-ink-soft">{d.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works: a real sequence. */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
          <h2 className="text-2xl font-black sm:text-3xl">Three steps, five minutes</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-lg font-black text-white">{i + 1}</span>
                <div>
                  <h3 className="font-black">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          <ul className="mt-12 grid gap-x-8 gap-y-4 border-t border-line pt-10 sm:grid-cols-2 lg:grid-cols-3">
            {EXTRAS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm font-bold">
                <Icon className="size-5 shrink-0 text-brand-600" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </section>

        {/* Free and Premium side by side. */}
        <section aria-labelledby="plans" className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
          <h2 id="plans" className="text-2xl font-black sm:text-3xl">Free, or Premium</h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft">
            Right now everything is free while we&apos;re new, Premium features included, with 20 AI uses a month. Here&apos;s what each plan
            gets once paid plans start. Free stays free.
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="flex flex-col rounded-[1.75rem] bg-surface p-6 sm:p-7">
              <h3 className="text-xl font-black">{free.name}</h3>
              <p className="mt-1 text-sm text-ink-soft">{free.blurb}</p>
              <p className="mt-4 text-3xl font-black">{formatPrice(0, currency)}</p>
              <p className="text-sm font-bold text-ink-soft">always</p>
              <ul className="mt-5 space-y-2.5 text-sm">
                {free.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col rounded-[1.75rem] bg-brand-600 p-6 text-white sm:p-7">
              <h3 className="text-xl font-black">{premium.name}</h3>
              <p className="mt-1 text-sm text-white/85">{premium.blurb}</p>
              <p className="mt-4 text-3xl font-black">{formatPrice(0, currency)}</p>
              <p className="text-sm font-bold text-white/85">free while we&apos;re new · later {premiumLater} a month</p>
              <ul className="mt-5 space-y-2.5 text-sm">
                {["Everything in Free", "AI tailored CVs and cover letters, written from your real experience", "Interview coach: practise out loud and get feedback", "Telegram alerts: new jobs, reminders and employer replies", ...premium.features.slice(1)].map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-white" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-4 text-sm text-ink-soft">
            There&apos;s also Pro in between, with 100 AI uses a month and Telegram alerts.{" "}
            <Link href="/pricing" className="font-bold text-brand-700 underline underline-offset-2 dark:text-brand-300">
              See all plans
            </Link>
          </p>
        </section>

        {/* Employers. */}
        <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
          <div className="flex flex-col gap-4 rounded-[1.75rem] bg-sun p-6 text-sun-ink sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="flex items-start gap-3">
              <Megaphone className="mt-0.5 size-6 shrink-0" aria-hidden />
              <div>
                <h2 className="text-lg font-black">Hiring?</h2>
                <p className="text-sm font-bold">Post a job or freelance project. People apply right inside {PRODUCT_NAME}, and you manage them in one place. Free for now.</p>
              </div>
            </div>
            <Link href="/employers" className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[#12193a] px-5 text-sm font-black text-white">
              See how hiring works
            </Link>
          </div>
        </section>

        {/* Last call. */}
        <section className="bg-night text-white dark:bg-brand-600">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:py-16">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Your next job is probably already open.</h2>
              <p className="mt-2 text-white/75">Let&apos;s find it. It takes five minutes to set up.</p>
            </div>
            <Link href={start.href} className="inline-flex h-12 w-full items-center justify-center rounded-full bg-white px-6 text-base font-black text-[#12193a] md:w-auto">
              {start.label}
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
