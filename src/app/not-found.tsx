import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm font-medium text-brand-700">404</p>
      <h1 className="text-2xl font-semibold">We can&apos;t find that page</h1>
      <p className="text-sm text-ink-soft">It may have moved, or the link might be wrong.</p>
      <Link href="/" className={buttonVariants({ variant: "secondary" })}>
        Go home
      </Link>
    </main>
  );
}
