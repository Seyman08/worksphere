import Link from "next/link";
import { Building2, Clock, ExternalLink, MapPin, Wallet } from "lucide-react";
import { ARRANGEMENT_LABELS, CATEGORY_LABELS } from "@/lib/discovery-params";
import { formatPay, freshness, relativeDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ScoredRow } from "@/server/discovery";
import { MatchBadge } from "./match-badge";
import { SaveButton } from "./save-button";

export function payFor(r: Pick<ScoredRow, "salary_min" | "salary_max" | "salary_currency" | "salary_period" | "budget_min" | "budget_max" | "hourly_min" | "hourly_max" | "freelance_currency">) {
  return (
    formatPay(r.salary_min, r.salary_max, r.salary_currency, r.salary_period) ??
    formatPay(r.hourly_min, r.hourly_max, r.freelance_currency, "hour") ??
    formatPay(r.budget_min, r.budget_max, r.freelance_currency, "project")
  );
}

const FRESH_TONE = { new: "text-success-600", fresh: "text-ink-faint", ageing: "text-ink-faint", stale: "text-warning-900" };

export function OpportunityCard({ row }: { row: ScoredRow }) {
  const pay = payFor(row);
  const fresh = freshness(row.published_at, row.discovered_at);
  const place = [row.location_text ?? row.city, row.arrangement !== "unspecified" ? ARRANGEMENT_LABELS[row.arrangement] : null]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(" · ");

  return (
    <article className="rounded-xl border border-line bg-surface p-5 transition-colors hover:border-brand-200">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-ink-soft">{CATEGORY_LABELS[row.category] ?? row.category}</span>
            <MatchBadge match={row.match} />
            {fresh.tone === "new" ? <span className="text-xs font-medium text-success-600">New</span> : null}
          </div>
          <h2 className="text-base font-semibold leading-snug">
            <Link href={`/discover/${row.id}`} className="hover:text-brand-700 hover:underline">
              {row.title}
            </Link>
          </h2>
          {row.organisation_name ? (
            <p className="flex items-center gap-1.5 text-sm text-ink-soft">
              <Building2 className="size-3.5 shrink-0" aria-hidden /> {row.organisation_name}
            </p>
          ) : null}
        </div>
        <SaveButton opportunityId={row.id} initialSaved={row.saved} />
      </div>

      <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
        {place ? (
          <div className="flex items-center gap-1.5">
            <dt className="sr-only">Location</dt>
            <MapPin className="size-3.5" aria-hidden />
            <dd>{place}</dd>
          </div>
        ) : null}
        <div className="flex items-center gap-1.5">
          <dt className="sr-only">Pay</dt>
          <Wallet className="size-3.5" aria-hidden />
          <dd>{pay ?? <span className="text-ink-faint">Pay not listed</span>}</dd>
        </div>
        <div className={cn("flex items-center gap-1.5", FRESH_TONE[fresh.tone])}>
          <dt className="sr-only">Posted</dt>
          <Clock className="size-3.5" aria-hidden />
          <dd>
            {row.published_at ? `Posted ${relativeDate(row.published_at)?.toLowerCase()}` : `Found ${relativeDate(row.discovered_at)?.toLowerCase()}`}
            {fresh.tone === "stale" ? ` · ${fresh.label}` : ""}
          </dd>
        </div>
        {row.deadline_at ? (
          <div className="flex items-center gap-1.5">
            <dt>Closes</dt>
            <dd>{relativeDate(row.deadline_at)}</dd>
          </div>
        ) : null}
      </dl>

      {row.match.score !== null ? <p className="mt-3 text-sm text-ink-soft">{row.match.summary}</p> : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-faint">
        <span>
          {row.is_user_submitted ? (
            "Added by you"
          ) : row.original_url ? (
            // Followed link back to the source, as its terms require.
            <a href={row.original_url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 hover:text-ink hover:underline">
              External listing via {row.source_name ?? "source"} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : (
            `External listing via ${row.source_name ?? "source"}`
          )}
        </span>
        {row.skills.length ? <span className="truncate">{row.skills.slice(0, 5).join(" · ")}</span> : null}
      </div>
    </article>
  );
}
