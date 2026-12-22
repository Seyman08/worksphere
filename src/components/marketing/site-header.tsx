import Link from "next/link";
import { Logo } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";

/** The simple top bar for public pages. */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
      <Logo href="/" />
      <nav className="flex items-center gap-1 sm:gap-2">
        <Link href="/jobs" className={buttonVariants({ variant: "ghost", size: "sm", className: "hidden min-[480px]:inline-flex" })}>
          Jobs
        </Link>
        {signedIn ? (
          <Link href="/overview" className={buttonVariants({ size: "sm" })}>
            My Home
          </Link>
        ) : (
          <>
            <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
            <Link href="/signup" className={buttonVariants({ size: "sm" })}>
              Join free
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-ink-faint sm:px-6">
        <span>© {new Date().getFullYear()} Worksphere</span>
        <div className="flex flex-wrap gap-4">
          <Link href="/jobs" className="hover:text-ink">Jobs</Link>
          <Link href="/employers" className="hover:text-ink">For employers</Link>
          <Link href="/pricing" className="hover:text-ink">Pricing</Link>
          <Link href="/legal/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/legal/terms" className="hover:text-ink">Terms</Link>
        </div>
      </div>
    </footer>
  );
}
