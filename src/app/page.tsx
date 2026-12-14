import Link from "next/link";
import { BarChart3, Compass, FileText, KanbanSquare, ShieldCheck, Sparkles } from "lucide-react";
import { Logo, PRODUCT_NAME } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";

const PILLARS = [
  { icon: Compass, title: "Discover", text: "Jobs, freelance projects and contracts from permitted sources, with the original listing always one click away." },
  { icon: ShieldCheck, title: "Evaluate", text: "Match scores that explain themselves, and risk checks that show their evidence instead of guessing." },
  { icon: Sparkles, title: "Pursue", text: "Tailor CVs, cover letters and proposals from your real experience. Nothing invented, nothing sent without you." },
  { icon: KanbanSquare, title: "Manage", text: "Separate pipelines for applications and freelance proposals, with a full history of every step." },
  { icon: FileText, title: "Organise", text: "Every CV version, letter and certificate in one private library, linked to where you used it." },
  { icon: BarChart3, title: "Improve", text: "See what converts: response rates, interview rates and proposal wins, only when there's enough data to mean something." },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonVariants()}>
            Get started
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-4xl px-6 pb-16 pt-14 text-center sm:pt-24">
          <p className="mb-4 inline-flex rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft">
            Employment · Freelance · Contracts · Internships
          </p>
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
            One workspace for finding and managing work.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-lg text-ink-soft">
            {PRODUCT_NAME} brings your search, applications, proposals, documents and follow-ups together, so you always know
            what to do next.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonVariants({ size: "lg" })}>
              Create a free account
            </Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "secondary" })}>
              I already have an account
            </Link>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-24 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-line bg-surface p-6">
              <Icon className="size-5 text-brand-600" aria-hidden />
              <h2 className="mt-3 font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-ink-soft">{text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-ink-faint">
          <span>© {new Date().getFullYear()} {PRODUCT_NAME}</span>
          <div className="flex gap-4">
            <Link href="/legal/privacy" className="hover:text-ink">
              Privacy
            </Link>
            <Link href="/legal/terms" className="hover:text-ink">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
