import Link from "next/link";
import { MapPin } from "lucide-react";
import { REGIONS, REGION_KEYS, type RegionKey } from "@/lib/regions";
import { cn } from "@/lib/utils";

/**
 * One tap to narrow by place: All, Nigeria, Africa, UK, Europe, Remote, Asia,
 * Americas. The chip for where you are is marked "Near you" but never applied
 * for you, so the list stays a mix until you choose.
 */
export function RegionChips({
  active,
  country,
  nearYou,
  hrefFor,
}: {
  active: RegionKey | null;
  country: string | null;
  nearYou: RegionKey | null;
  hrefFor: (region: RegionKey | null) => string;
}) {
  const chip = (on: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-extrabold transition-colors",
      on ? "bg-brand-600 text-white" : "border border-line bg-surface text-ink-soft hover:text-ink",
    );
  return (
    <nav aria-label="Where" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      <Link href={hrefFor(null)} aria-current={!active && !country ? "true" : undefined} className={chip(!active && !country)}>
        All
      </Link>
      {REGION_KEYS.map((k) => {
        const on = active === k && !country;
        const near = nearYou === k && !on;
        return (
          <Link key={k} href={hrefFor(k)} aria-current={on ? "true" : undefined} className={cn(chip(on), near && "border-brand-500 text-brand-700")}>
            {near ? <MapPin className="size-3.5" aria-hidden /> : null}
            {REGIONS[k].label}
            {near ? <span className="sr-only"> (near you)</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
