import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, MessagesSquare, ShieldCheck, Users } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { getCurrentUser } from "@/lib/auth/session";
import { PRICES, formatPrice, type Currency } from "@/lib/pricing";
import { visitorCurrency } from "@/server/location";

export const metadata: Metadata = {
  title: "Hire on Worksphere",
  description: "Post a job or freelance project free. People apply inside Worksphere, and you manage every applicant in one place.",
};

const FEATURES = [
  { icon: ClipboardList, title: "Your own questions", text: "Add screening questions, written or yes/no, so every applicant answers what you need to know." },
  { icon: Users, title: "Every applicant in one place", text: "See each CV and answer, and move people through New, Shortlisted, Interview, Offer and Hired." },
  { icon: MessagesSquare, title: "Message applicants", text: "Talk to applicants inside Worksphere, and keep private notes on each one that they never see." },
  { icon: ShieldCheck, title: "Checked before it's live", text: "We review every post before it goes up, so job seekers can trust what they see, and so can you." },
];

const STEPS = [
  { title: "Write your post", text: "A job, contract, internship or freelance project, with your questions." },
  { title: "We review it", text: "We check it's a real role with clear details, then put it live." },
  { title: "Choose who to talk to", text: "Applications arrive in your list for 30 days. Shortlist, message and hire." },
];

export default async function EmployersPage() {
  const [user, currency] = await Promise.all([getCurrentUser().catch(() => null), visitorCurrency().catch(() => "gbp" as Currency)]);
  const post = formatPrice(PRICES[currency].job_post, currency);
  const start = user ? "/hiring/new" : "/signup";

  return (
    <div className="min-h-dvh">
      <SiteHeader signedIn={Boolean(user)} />
      <main>
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-10">
          <h1 className="max-w-3xl text-balance text-[2.1rem] font-black leading-[1.08] tracking-tight sm:text-5xl">
            Hire people who are looking right now.
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-base leading-relaxed text-ink-soft sm:text-lg">
            Post a job or freelance project on Worksphere. People apply inside the app with their CV and answers, and you manage every
            applicant in one place. Free while we&apos;re new.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href={start} className="inline-flex h-12 items-center justify-center rounded-full bg-brand-600 px-6 text-base font-black text-white hover:bg-brand-700">
              Post a job free
            </Link>
            <Link href="/pricing" className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-6 text-base font-black">
              See pricing
            </Link>
          </div>
        </section>

        <section className="bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon className="size-6 text-brand-600" aria-hidden />
                <h2 className="mt-3 text-lg font-black">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-2xl font-black sm:text-3xl">How it works</h2>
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
          <p className="mt-10 rounded-2xl bg-surface p-5 text-sm">
            <strong className="font-black">Price:</strong> free while we&apos;re new. Later, each post will cost {post} for 30 days.
          </p>
        </section>

        <section className="bg-night text-white dark:bg-brand-600">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Your next hire might be searching today.</h2>
              <p className="mt-2 text-white/75">It takes a few minutes to write a post.</p>
            </div>
            <Link href={start} className="inline-flex h-12 w-full items-center justify-center rounded-full bg-white px-6 text-base font-black text-[#12193a] md:w-auto">
              Post a job free
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
