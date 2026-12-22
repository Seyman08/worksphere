import Link from "next/link";

export const PRODUCT_NAME = "Worksphere";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-2.5 text-lg font-black text-ink">
      <span className="flex size-10 items-center justify-center rounded-2xl bg-brand-600 text-lg font-black text-white" aria-hidden>
        W
      </span>
      {PRODUCT_NAME}
    </Link>
  );
}
