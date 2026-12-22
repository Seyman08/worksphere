import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { marketplaceLinks } from "@/lib/marketplaces";

/** Shortcuts to freelance sites whose listings we can't show here. */
export function FreelanceMarketplaces({ keyword }: { keyword: string }) {
  const links = marketplaceLinks(keyword);
  return (
    <section aria-labelledby="marketplaces-heading" className="rounded-xl border border-line bg-surface p-4">
      <h2 id="marketplaces-heading" className="text-sm font-semibold text-ink">
        Freelance marketplaces
      </h2>
      <p className="mt-1 text-xs text-ink-soft">
        These sites don&apos;t let us show their projects here. Open one, and save any project you like with the{" "}
        <Link href="/settings/extension" className="text-brand-700 hover:underline">
          Worksphere browser extension
        </Link>
        .
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {links.map((m) => (
          <li key={m.key}>
            <a
              href={m.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-full items-start justify-between gap-2 rounded-lg border border-line p-3 text-sm hover:border-brand-500 hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand-200"
            >
              <span>
                <span className="block font-medium text-ink">{m.name}</span>
                <span className="block text-xs text-ink-soft">{m.blurb}</span>
              </span>
              <ExternalLink className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
