import type { Metadata } from "next";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Logo } from "@/components/brand";
import { SearchSuggest } from "@/components/discover/search-suggest";
import { RegionChips } from "@/components/discover/region-chips";
import { COUNTRIES } from "@/lib/countries";
import { regionForCountry } from "@/lib/regions";
import { visitorCountry } from "@/server/location";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";
import { formatPay, relativeDate } from "@/lib/format";
import { PLACES, PUBLIC_MAX_PAGES, PUBLIC_PAGE_SIZE, parsePublicSearch, searchPublicJobs, type PlaceKey } from "@/server/public/search";

const ARRANGEMENT: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site", unspecified: "" };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const { q, where, country } = parsePublicSearch(await searchParams);
  const place = country ? (COUNTRIES.find((c) => c.code === country)?.name ?? country) : where ? PLACES[where].label : null;
  const inPlace = where === "remote" ? " (remote)" : place ? ` in ${place}` : "";
  const title = q ? `${q} jobs${inPlace}` : where === "remote" ? "Open remote jobs" : place ? `Open jobs in ${place}` : "Open jobs";
  return {
    title,
    description: place && where !== "remote"
      ? `Open jobs, freelance work and internships in ${place}, each one checked still open in the last few days. Free to search.`
      : where === "remote"
        ? "Remote jobs and freelance work, each one checked still open in the last few days, including roles open to people in Nigeria and across Africa. Free to search."
        : "Search jobs, freelance work and internships that are checked open, in Nigeria, across Africa, the UK and remote.",
    // The plain list and each place's list are for search engines; typed searches would be near copies.
    robots: q ? { index: false, follow: true } : undefined,
    alternates: { canonical: country ? `/jobs?country=${country}` : where ? `/jobs?where=${where}` : "/jobs" },
  };
}

function href(q: string, where: PlaceKey | null, page = 1, country: string | null = null) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (where) p.set("where", where);
  if (country) p.set("country", country);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `/jobs?${s}` : "/jobs";
}

export default async function PublicJobsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parsePublicSearch(await searchParams);
  const { q, where, country, page } = params;
  const [user, result, near] = await Promise.all([
    getCurrentUser().catch(() => null),
    searchPublicJobs(params).catch(() => null),
    visitorCountry().catch(() => null),
  ]);
  const nearYou = regionForCountry(near);
  const countryName = country ? (COUNTRIES.find((c) => c.code === country)?.name ?? country) : null;
  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const pages = Math.min(PUBLIC_MAX_PAGES, Math.ceil((result?.shown ?? 0) / PUBLIC_PAGE_SIZE));

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Logo href="/" />
        {user ? (
          <Link href="/overview" className={buttonVariants({ variant: "secondary", size: "sm" })}>My Home</Link>
        ) : (
          <Link href="/signup" className={buttonVariants({ size: "sm" })}>Join free</Link>
        )}
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
        <h1 className="text-2xl font-black sm:text-3xl">
          {countryName ? `Open jobs in ${countryName}` : where === "remote" ? "Open remote jobs" : where ? `Open jobs in ${PLACES[where].label}` : "Find open jobs"}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">Every job here was checked open in the last few days.</p>

        <form action="/jobs" className="mt-5 flex gap-2">
          <SearchSuggest
            key={q}
            defaultValue={q}
            placeholder="Job title, skill or company"
            ariaLabel="Search jobs"
            className="flex-1"
            inputClassName="h-12 w-full rounded-full border border-line bg-surface pl-10 pr-4 text-base focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200"
          />
          {where ? <input type="hidden" name="where" value={where} /> : null}
          {country ? <input type="hidden" name="country" value={country} /> : null}
          <button type="submit" className={buttonVariants({ size: "lg" })}>Search</button>
        </form>

        <div className="mt-3">
          <RegionChips active={where} country={country} nearYou={nearYou} hrefFor={(k) => href(q, k)} />
        </div>
        <form action="/jobs" className="mt-2 flex items-center gap-2">
          {q ? <input type="hidden" name="q" value={q} /> : null}
          <label htmlFor="jobs-country" className="text-sm font-bold text-ink-soft">
            Or a country
          </label>
          <select id="jobs-country" name="country" defaultValue={country ?? ""} className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-3 text-sm sm:max-w-xs">
            <option value="">Any country</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit" className={buttonVariants({ size: "sm", variant: "secondary" })}>
            Show
          </button>
        </form>

        {result === null ? (
          <p className="mt-8 rounded-2xl bg-surface p-5 text-sm">Search isn&apos;t answering right now. Try again in a minute.</p>
        ) : rows.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-surface p-5">
            <p className="font-black">No open jobs match that yet.</p>
            <p className="mt-1 text-sm text-ink-soft">
              Try fewer words, or another place. When you join, we also search more job sites for your exact role and tell you when new ones appear.
            </p>
          </div>
        ) : (
          <>
            <p className="mt-6 text-sm font-bold text-ink-soft">
              {total > 1000 ? "1,000+" : total.toLocaleString("en-GB")} open {total === 1 ? "job" : "jobs"}
            </p>
            <ul className="mt-3 space-y-3">
              {rows.map((r) => {
                const pay = formatPay(r.salary_min, r.salary_max, r.salary_currency, r.salary_period);
                const how = ARRANGEMENT[r.arrangement] ?? "";
                const place = [r.location_text, r.location_text?.toLowerCase().includes(how.toLowerCase()) ? "" : how].filter(Boolean).join(" · ");
                return (
                  <li key={r.id}>
                    <Link href={`/jobs/${r.id}`} className="block rounded-2xl bg-surface p-4 hover:ring-2 hover:ring-brand-200 sm:p-5">
                      <p className="font-black leading-snug">{r.title}</p>
                      {r.organisation_name ? <p className="text-sm font-bold text-ink-soft">{r.organisation_name}</p> : null}
                      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-ink-soft">
                        {place ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3.5" aria-hidden /> {place}
                          </span>
                        ) : null}
                        {pay ? <span>{pay}</span> : null}
                        <span>{relativeDate(r.published_at ?? r.discovered_at)}</span>
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>

            {pages > 1 ? (
              <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-3">
                {page > 1 ? <Link href={href(q, where, page - 1, country)} className={buttonVariants({ variant: "secondary" })}>Previous</Link> : <span />}
                <span className="text-sm font-bold text-ink-soft">Page {page} of {pages}</span>
                {page < pages ? <Link href={href(q, where, page + 1, country)} className={buttonVariants({ variant: "secondary" })}>Next</Link> : <span />}
              </nav>
            ) : null}
          </>
        )}

        {user ? null : (
          <section className="mt-10 rounded-[1.75rem] bg-brand-600 p-6 text-white sm:p-8">
            <h2 className="text-xl font-black">See which of these fits you best</h2>
            <p className="mt-1 text-sm text-white/85">
              Upload your CV and we rank every open job against your skills, find more for your exact role, and get your CV ready for each one.
            </p>
            <Link href="/signup" className="mt-4 inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-black text-[#12193a]">
              Get started free
            </Link>
          </section>
        )}
      </main>
    </div>
  );
}
