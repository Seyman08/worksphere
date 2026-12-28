import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Compass, Info, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { SaveSearchButton } from "@/components/alerts/alert-controls";
import { DiscoverFilters } from "@/components/discover/filters";
import { FreelanceMarketplaces } from "@/components/discover/marketplaces";
import { OpportunityCard } from "@/components/discover/opportunity-card";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { MATCH_POOL, SORTS, describeSearch, effectiveSort, parseDiscoverParams, toQueryString, type DiscoverParams } from "@/lib/discovery-params";
import { createClient } from "@/lib/supabase/server";
import { loadMatchProfile, searchOpportunities } from "@/server/discovery";
import { SearchSuggest } from "@/components/discover/search-suggest";
import { PlaceBar } from "@/components/discover/place-bar";
import { TOO_FAST } from "@/server/rate-limit";
import { visitorCountry } from "@/server/location";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { querySearchRunning, searchSitesForQuery } from "@/server/ingestion/profile-search";
import { SearchingRefresh } from "@/components/overview/searching-refresh";

// Room for the background job-site search a search can start.
export const maxDuration = 60;

export const metadata: Metadata = { title: "Discover" };

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireOnboardedUser();
  const raw = await searchParams;
  const params = parseDiscoverParams(raw);
  const sort = effectiveSort(params);

  const supabase = await createClient();
  const [{ data: sources }, roles] = await Promise.all([
    supabase.from("opportunity_sources").select("key, name, status, last_success_at").order("name"),
    // The person's own roles, offered first in the search suggestions.
    loadMatchProfile(user.id).then((p) => p.preferredTitles.slice(0, 5)).catch(() => [] as string[]),
  ]);
  const liveSources = (sources ?? []).filter((s) => s.status === "active" && s.key !== "user_submitted");
  const neverSynced = liveSources.every((s) => !s.last_success_at);
  const filtersActive = toQueryString({ ...params, q: "", sort: null, page: 1, region: null, country: null, work: [] }) !== "";
  const nearCountry = await visitorCountry(user.id).catch(() => null);
  const query = Object.fromEntries(Object.entries(raw).filter((e): e is [string, string | string[]] => e[1] !== undefined));

  return (
    <>
      <PageHeader
        title="Discover"
        description="Jobs, freelance work and contracts from permitted sources, matched to your profile."
        actions={
          <>
            <SaveSearchButton query={toQueryString({ ...params, page: 1, sort: null })} suggestedName={params.q || describeSearch(params)} hasKeywords={Boolean(params.q)} />
            <Link href="/alerts" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Job alerts
            </Link>
            <Link href="/discover/sources" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              <Info aria-hidden /> Sources
            </Link>
            <Link href="/discover/new" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Plus aria-hidden /> Add one you found
            </Link>
          </>
        }
      />

      <form method="get" action="/discover" className="mb-6 flex flex-col gap-2 sm:flex-row" role="search">
        <SearchSuggest
          key={params.q}
          defaultValue={params.q}
          roles={roles}
          placeholder="Job title, skill or company"
          ariaLabel="Search opportunities"
          className="flex-1"
          inputClassName="h-11 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-base sm:text-sm focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200"
        />
        {/* Keep current filters when searching. */}
        {[...new URLSearchParams(toQueryString({ ...params, q: "", sort: null, page: 1 }))].map(([k, v], i) => (
          <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
        ))}
        <select name="sort" defaultValue={sort} aria-label="Sort by" className="h-11 rounded-lg border border-line bg-surface px-3 text-sm">
          {Object.entries(SORTS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonVariants({ size: "lg" })}>
          Search
        </button>
      </form>

      <div className="-mt-3 mb-6">
        <PlaceBar path="/discover" query={query} country={params.country} work={params.work.length === 1 ? (params.work[0] ?? null) : null} nearCountry={nearCountry} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside aria-label="Filters" className="lg:sticky lg:top-20 lg:self-start">
          <details className="lg:hidden" open={filtersActive}>
            <summary className={buttonVariants({ variant: "secondary", size: "sm" })}>Filters{filtersActive ? " (on)" : ""}</summary>
            <div className="mt-3">
              <DiscoverFilters params={params} sources={(sources ?? []).map((s) => ({ key: s.key, name: s.name }))} />
            </div>
          </details>
          <div className="hidden lg:block">
            <DiscoverFilters params={params} sources={(sources ?? []).map((s) => ({ key: s.key, name: s.name }))} />
          </div>
        </aside>

        <section aria-live="polite" className="min-w-0 space-y-4">
          <Suspense key={toQueryString(params)} fallback={<ResultsSkeleton />}>
            <DiscoverResults userId={user.id} params={params} sort={sort} neverSynced={neverSynced} filtersActive={filtersActive} />
          </Suspense>
          <FreelanceMarketplaces keyword={params.q} />
        </section>
      </div>
    </>
  );
}

function ResultsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading opportunities">
      <div className="skeleton h-5 w-40 rounded" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton h-32 rounded-xl" />
      ))}
    </div>
  );
}

async function DiscoverResults({
  userId,
  params,
  sort,
  neverSynced,
  filtersActive,
}: {
  userId: string;
  params: DiscoverParams;
  sort: string;
  neverSynced: boolean;
  filtersActive: boolean;
}) {
  const result = await searchOpportunities(userId, params).then(
    (r) => ({ ok: true as const, ...r }),
    (e: Error) => {
      console.error("[discover]", e);
      return { ok: false as const, tooFast: e.message === TOO_FAST };
    },
  );
  // Few proven-open jobs for what they typed? Ask the job sites for it now,
  // in the background (at most every 6 hours per search), and say so.
  let lookingFurther = false;
  if (result.ok && params.q.trim().length >= 3 && result.total < 30 && params.page === 1) {
    const admin = createAdminClient();
    if (await querySearchRunning(admin, params.q).catch(() => false)) lookingFurther = true;
    else {
      const q = params.q;
      const since = new Date(new Date().getTime() - 6 * 3_600_000).toISOString();
      const { data: recent } = await admin.from("query_searches").select("query").eq("query", q.replace(/["()]/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120)).gte("searched_at", since).maybeSingle();
      if (!recent) {
        lookingFurther = true;
        after(() => searchSitesForQuery(createAdminClient(), q).catch((e) => console.error("[discover] site search", e)));
      }
    }
  }

  return (
    <>
          {lookingFurther ? (
            <Alert tone="info">
              <span className="block font-bold">Searching more job sites for “{params.q}”…</span>
              We only show jobs we&apos;ve confirmed are still open, so new ones appear here as they&apos;re checked (usually within a minute or two).
              <SearchingRefresh />
            </Alert>
          ) : null}
          {!result.ok ? (
            <Alert tone="error">{"tooFast" in result && result.tooFast ? TOO_FAST : "We couldn't load opportunities right now. Refresh to try again."}</Alert>
          ) : result.total === 0 ? (
            neverSynced && !params.q && !filtersActive ? (
              <EmptyState
                icon={Compass}
                title="No opportunities yet"
                description={
                  <>
                    Listings appear once the sources have been fetched. If you run this app yourself, run <code className="rounded bg-muted px-1">npm run ingest</code> (see the README). Meanwhile, you can{" "}
                    <Link href="/discover/new" className="text-brand-700 hover:underline">
                      add an opportunity you found
                    </Link>
                    .
                  </>
                }
              />
            ) : (
              <EmptyState
                icon={Search}
                title="No matches for that search"
                description="Try fewer filters, a broader keyword, or a different country."
                action={
                  <Link href="/discover" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                    Clear search and filters
                  </Link>
                }
              />
            )
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-ink-soft">
                <p>
                  {result.total > 1000 ? "1,000+" : result.total.toLocaleString("en-GB")} {result.total === 1 ? "opportunity" : "opportunities"}
                  {sort === "match" ? ", best matches first" : ""}
                </p>
                {result.matchCapped ? <p className="text-xs text-ink-faint">Ranking the {MATCH_POOL} newest results by match.</p> : null}
              </div>
              {result.degraded ? (
                <Alert tone="info">Search is busy right now, so here are the newest listings. Filters and match scores will be back shortly.</Alert>
              ) : null}
              {result.profileIsEmpty ? (
                <Alert tone="info">
                  Add skills and target roles to{" "}
                  <Link href="/profile" className="font-medium underline">
                    your profile
                  </Link>{" "}
                  to get match scores.
                </Alert>
              ) : null}
              {result.rows.map((row, i) => (
                // Results flow in one after another after a search.
                <div key={row.id} className="animate-rise-in" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                  <OpportunityCard row={row} />
                </div>
              ))}
              {result.pageCount > 1 ? (
                <nav aria-label="Pagination" className="flex items-center justify-between pt-2 text-sm">
                  {params.page > 1 ? (
                    <Link href={`/discover${toQueryString(params, { page: params.page - 1 })}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      Previous
                    </Link>
                  ) : (
                    <span />
                  )}
                  <span className="text-ink-faint">
                    Page {params.page} of {result.pageCount}
                  </span>
                  {params.page < result.pageCount ? (
                    <Link href={`/discover${toQueryString(params, { page: params.page + 1 })}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      Next
                    </Link>
                  ) : (
                    <span />
                  )}
                </nav>
              ) : null}
            </>
          )}
    </>
  );
}
