import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";
import { PRICES, formatPrice, type Currency } from "@/lib/pricing";
import { visitorCurrency } from "@/server/location";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Worksphere is free while we're new. See what the Free, Pro and Premium plans and job posts will cost later.",
};

const PLANS = [
  {
    key: "free",
    name: "Free",
    blurb: "Everything you need to find open jobs and keep track.",
    features: ["Every job checked open", "Your best match every day", "Job alerts, also in Telegram", "Track up to 25 applications", "Save up to 50 jobs", "Fill your profile from your CV"],
  },
  {
    key: "pro",
    name: "Pro",
    blurb: "For an active search, with AI help for each application.",
    features: ["Everything in Free", "100 AI uses a month: tailored CV, cover letter, interview prep", "Track up to 500 applications", "5 versions of your CV", "Insights on what's working"],
  },
  {
    key: "premium",
    name: "Premium",
    blurb: "For heavy searches and freelancers juggling many clients.",
    features: ["Everything in Pro", "1,000 AI uses a month", "Connect your email inbox to your applications", "20 versions of your CV", "Track up to 5,000 applications"],
  },
] as const;

function price(key: "free" | "pro" | "premium", currency: Currency) {
  if (key === "free") return { now: formatPrice(0, currency), later: null };
  const p = PRICES[currency][key];
  return { now: formatPrice(0, currency), later: `${formatPrice(p.month, currency)} a month, or ${formatPrice(p.year, currency)} a year` };
}

export default async function PricingPage() {
  const [user, currency] = await Promise.all([getCurrentUser().catch(() => null), visitorCurrency().catch(() => "gbp" as Currency)]);
  const post = formatPrice(PRICES[currency].job_post, currency);

  return (
    <div className="min-h-dvh">
      <SiteHeader signedIn={Boolean(user)} />
      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <h1 className="text-3xl font-black sm:text-4xl">Pricing</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Worksphere is free while we&apos;re new: everyone gets the whole app at no cost, with 20 AI uses a month. The prices below are
          what we plan to charge later. The Free plan will always stay free.
        </p>

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {PLANS.map((plan) => {
            const p = price(plan.key, currency);
            return (
              <section key={plan.key} aria-labelledby={`plan-${plan.key}`} className={`flex flex-col rounded-[1.75rem] p-6 ${plan.key === "pro" ? "bg-brand-600 text-white" : "bg-surface"}`}>
                <h2 id={`plan-${plan.key}`} className="text-xl font-black">{plan.name}</h2>
                <p className={`mt-1 text-sm ${plan.key === "pro" ? "text-white/85" : "text-ink-soft"}`}>{plan.blurb}</p>
                <p className="mt-5 text-3xl font-black">{p.now}</p>
                <p className={`text-sm font-bold ${plan.key === "pro" ? "text-white/85" : "text-ink-soft"}`}>{p.later ? `now · later ${p.later}` : "always"}</p>
                <ul className="mt-5 flex-1 space-y-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className={`mt-0.5 size-4 shrink-0 ${plan.key === "pro" ? "text-white" : "text-brand-600"}`} aria-hidden />
                      {f}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <section aria-labelledby="employers" className="mt-6 flex flex-col gap-4 rounded-[1.75rem] bg-sun p-6 text-sun-ink sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 id="employers" className="text-xl font-black">Hiring?</h2>
            <p className="mt-1 text-sm font-bold">
              Posting a job or freelance project is free while we&apos;re new. Later, each post will cost {post} for 30 days.
            </p>
          </div>
          <Link href="/employers" className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[#12193a] px-5 text-sm font-black text-white">
            See how hiring works
          </Link>
        </section>

        <p className="mt-6 text-sm text-ink-soft">
          Prices are shown in {currency.toUpperCase()} for where you are. Nothing is charged today, and we&apos;ll tell everyone well before
          paid plans start.
        </p>
        {user ? null : (
          <Link href="/signup" className={buttonVariants({ size: "lg", className: "mt-6" })}>
            Get started free
          </Link>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
