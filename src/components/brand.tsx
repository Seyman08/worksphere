import Link from "next/link";

export const PRODUCT_NAME = "Worksphere";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-semibold text-ink">
      <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white" aria-hidden>
        W
      </span>
      {PRODUCT_NAME}
    </Link>
  );
}
