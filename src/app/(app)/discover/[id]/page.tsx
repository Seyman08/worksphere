import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Building2, CircleCheck, CircleDashed, CircleMinus, CircleX, ExternalLink } from "lucide-react";
import { EmployerPanel, ListingChecks, type EmployerFacts } from "@/components/discover/listing-checks";
import { LiveCheck } from "@/components/discover/live-check";
import { MatchBadge } from "@/components/discover/match-badge";
import { SaveButton } from "@/components/discover/save-button";
import { TrackButton } from "@/components/pipeline/track-button";
import { kindForCategory } from "@/lib/pipeline";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { ARRANGEMENT_LABELS, CATEGORY_LABELS, EMPLOYMENT_TYPE_LABELS, LEVEL_LABELS } from "@/lib/discovery-params";
import { formatDate, formatPay, freshness, relativeDate } from "@/lib/format";
import { scoreMatch, type FactorStatus } from "@/lib/matching";
import { statusDef } from "@/lib/pipeline";
import { assessListing } from "@/lib/risk";
import { createClient } from "@/lib/supabase/server";
import { cleanDescription } from "@/lib/text";
import { loadMatchProfile } from "@/server/discovery";
import { LIVE_BOARD_SOURCES } from "@/server/liveness/run";
import { AiQuickStart } from "@/components/discover/ai-quick-start";
import { RaiseMatch } from "@/components/discover/raise-match";
import { matchBoost } from "@/lib/match-boost";
import { ShareButton } from "@/components/discover/share-button";
import { DeleteSubmitted } from "./delete-submitted";
import { ReportForm } from "./report-form";
import { OfficialBadge, QuestionsPanel, ReachPanel, ReplyScore, SalaryPanel } from "@/components/trust/trust-panels";
import { ReferralAsk } from "@/components/trust/trust-forms";
import { remoteReach } from "@/lib/trust";
import { interviewQuestionsFor, referralCount, replyStatsOf, salaryFor } from "@/server/trust/load";
import { visitorCountry } from "@/server/location";

export const metadata: Metadata = { title: "Opportunity" };

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const FACTOR_ICON: Record<FactorStatus, { icon: typeof CircleCheck; className: string; label: string }> = {
  match: { icon: CircleCheck, className: "text-success-600", label: "Matches" },
  partial: { icon: CircleMinus, className: "text-warning-900", label: "Partly matches" },
  mismatch: { icon: CircleX, className: "text-danger-600", label: "Doesn't match" },
  unknown: { icon: CircleDashed, className: "text-ink-faint", label: "Not enough information" },
};

export default async function OpportunityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> }) {
  const user = await requireOnboardedUser();
  const { id } = await params;
  const { added } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: opp }, { data: saved }, profile] = await Promise.all([
    supabase
      .from("opportunities")
      .select(
        "*, employment_details(*), freelance_details(*), contract_details(*), internship_details(*), source:opportunity_sources!opportunities_primary_source_id_fkey(key, name, kind, homepage_url), opportunity_skills(skills(name)), organisation:organisation_records(website, domain), client:client_records(payment_verified, identity_verified, hires_count, total_spent, total_spent_currency, review_count, average_rating)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("saved_opportunities").select("id").eq("user_id", user.id).eq("opportunity_id", id).maybeSingle(),
    loadMatchProfile(user.id),
  ]);
  if (!opp) notFound();

  const e = one(opp.employment_details as Record<string, unknown>[] | null);
  const f = one(opp.freelance_details as Record<string, unknown>[] | null);
  const c = one(opp.contract_details as Record<string, unknown>[] | null);
  const i = one(opp.internship_details as Record<string, unknown>[] | null);
  const source = one(opp.source as { key: string; name: string; kind: string; homepage_url: string | null } | null);
  const org = one(opp.organisation as { website: string | null; domain: string | null } | null);
  const client = one(
    opp.client as {
      payment_verified: boolean | null; identity_verified: boolean | null; hires_count: number | null; total_spent: number | null;
      total_spent_currency: string | null; review_count: number | null; average_rating: number | null;
    } | null,
  );

  // Posted directly on Worksphere: people apply here instead of on another site.
  const { data: hosted } = source?.key === "worksphere"
    ? await supabase.from("job_posts").select("id, status, employer_id").eq("opportunity_id", opp.id).maybeSingle()
    : { data: null };
  const { data: myHosted } = hosted
    ? await supabase.from("hosted_applications").select("id").eq("post_id", hosted.id).eq("applicant_id", user.id).maybeSingle()
    : { data: null };

  const orgName = (opp.organisation_name as string | null)?.trim() || null;
  const [{ data: reportCount }, { data: sameOrg }, { data: mine }] = await Promise.all([
    supabase.rpc("opportunity_open_report_count", { p_opportunity: opp.id }),
    orgName && !opp.is_user_submitted
      ? supabase
          .from("opportunities")
          .select("discovered_at, status, source:opportunity_sources!opportunities_primary_source_id_fkey(name)")
          .ilike("organisation_name", orgName.replace(/[%_\\]/g, "\\$&"))
          .eq("is_user_submitted", false)
          .order("discovered_at", { ascending: true })
          .limit(500)
      : Promise.resolve({ data: null }),
    orgName
      ? supabase
          .from("applications")
          .select("id, kind, title, status")
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .ilike("organisation_name", orgName.replace(/[%_\\]/g, "\\$&"))
          .limit(10)
      : Promise.resolve({ data: null }),
  ]);
  const assessment = assessListing({
    title: opp.title,
    description: opp.description,
    organisationName: orgName,
    sourceKind: source?.kind ?? null,
    sourceName: source?.name ?? null,
    isUserSubmitted: opp.is_user_submitted,
    openReports: Number(reportCount ?? 0),
    organisationWebsite: org?.website ?? (org?.domain ? `https://${org.domain}` : null),
    client: client ? { ...client, total_spent: client.total_spent === null ? null : Number(client.total_spent), average_rating: client.average_rating === null ? null : Number(client.average_rating) } : null,
  });
  const employer: EmployerFacts | null = orgName
    ? {
        name: orgName,
        website: org?.website ?? null,
        activeListings: (sameOrg ?? []).filter((o) => o.status === "active").length,
        sources: [...new Set((sameOrg ?? []).map((o) => one(o.source as unknown as { name: string } | null)?.name).filter((x): x is string => Boolean(x)))],
        firstSeen: (sameOrg ?? [])[0]?.discovered_at ?? null,
        yourRecords: (mine ?? []) as EmployerFacts["yourRecords"],
      }
    : null;
  const skills = ((opp.opportunity_skills ?? []) as { skills: { name: string } | { name: string }[] | null }[])
    .map((s) => one(s.skills)?.name)
    .filter((x): x is string => Boolean(x))
    .sort();

  const matchInput = {
    title: opp.title,
    category: opp.category,
    arrangement: opp.arrangement,
    country: opp.country,
    location_text: opp.location_text,
    skills,
    employment_type: (e?.employment_type as string) ?? null,
    salary_min: n(e?.salary_min),
    salary_max: n(e?.salary_max),
    salary_currency: (e?.salary_currency as string) ?? null,
    salary_period: (e?.salary_period as string) ?? null,
    seniority: (e?.seniority as string) ?? null,
    experience_years_min: n(e?.experience_years_min),
    sponsorship_available: (e?.sponsorship_available as boolean | null) ?? null,
    hourly_min: n(f?.hourly_min),
    hourly_max: n(f?.hourly_max),
    freelance_currency: (f?.currency as string) ?? null,
  };
  const match = scoreMatch(profile, matchInput);
  const boost = matchBoost(profile, matchInput);

  const pay =
    formatPay(n(e?.salary_min), n(e?.salary_max), e?.salary_currency as string, e?.salary_period as string) ??
    formatPay(n(c?.rate_min), n(c?.rate_max), c?.rate_currency as string, c?.rate_period as string) ??
    formatPay(n(i?.stipend_min), n(i?.stipend_max), i?.stipend_currency as string, i?.stipend_period as string) ??
    formatPay(n(f?.hourly_min), n(f?.hourly_max), f?.currency as string, "hour") ??
    formatPay(n(f?.budget_min), n(f?.budget_max), f?.currency as string, "project");
  const fresh = freshness(opp.published_at, opp.discovered_at);
  const expired = opp.status !== "active";

  // Trust signals: reply score, can they pay you here, pay, referrals, real questions.
  const viewerCountry = await visitorCountry(user.id).catch(() => null);
  const external = !opp.is_user_submitted;
  const [reply, salaries, questions, referrers] = await Promise.all([
    external ? replyStatsOf(orgName) : Promise.resolve(null),
    salaryFor(supabase, opp.title, (opp.country as string | null) ?? viewerCountry, (opp.city as string | null) ?? null).catch(() => []),
    external ? interviewQuestionsFor(supabase, orgName, 6).catch(() => []) : Promise.resolve([]),
    external && !expired ? referralCount(supabase, orgName).catch(() => 0) : Promise.resolve(0),
  ]);
  const reach = remoteReach(
    { arrangement: opp.arrangement, country: opp.country, location_text: opp.location_text, description: opp.description, employment_type: (e?.employment_type as string) ?? null },
    viewerCountry,
  );
  const official = source?.kind === "ats_board";

  const facts: [string, string | null][] = [
    ["Type", CATEGORY_LABELS[opp.category] ?? opp.category],
    ["Pay", pay ?? "Not listed"],
    ["Location", opp.location_text ?? opp.city ?? null],
    ["Way of working", ARRANGEMENT_LABELS[opp.arrangement] ?? null],
    ["Employment type", e?.employment_type ? EMPLOYMENT_TYPE_LABELS[e.employment_type as string] ?? null : null],
    ["Seniority", e?.seniority ? LEVEL_LABELS[e.seniority as string] ?? (e.seniority as string) : null],
    ["Experience asked for", e?.experience_years_min ? `${e.experience_years_min}+ years` : null],
    ["Visa sponsorship", e?.sponsorship_available === true ? "Listing says available" : e?.sponsorship_available === false ? "Listing says not available" : "Not mentioned"],
    ["Duration", (c?.duration_text as string) ?? (f?.estimated_duration as string) ?? (i?.duration_text as string) ?? null],
    ["Industry / team", opp.industry],
    ["Published", opp.published_at ? `${formatDate(opp.published_at)} (${relativeDate(opp.published_at)?.toLowerCase()})` : "Not stated by the source"],
    ["Deadline", formatDate(opp.deadline_at)],
    ["Last checked", opp.last_verified_at ? relativeDate(opp.last_verified_at) : null],
  ];

  return (
    <>
      <Link href="/discover" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Discover
      </Link>

      {added ? <Alert tone="success" className="mb-4">Added and saved. Only you can see opportunities you add.</Alert> : null}
      {expired ? (
        <Alert tone="warning" className="mb-4">
          {opp.liveness_result === "closed"
            ? "This job has closed: the employer's page says it's no longer available. We've taken it off Discover."
            : "This listing is no longer available from its source. It may have been filled or closed."}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-ink-soft">{CATEGORY_LABELS[opp.category]}</span>
              <MatchBadge match={match} />
              {fresh.tone === "stale" ? (
                <span className="inline-flex items-center gap-1 text-xs text-warning-900">
                  <AlertTriangle className="size-3.5" aria-hidden /> {fresh.label}
                </span>
              ) : null}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">{opp.title}</h1>
            {official ? <OfficialBadge company={orgName} /> : null}
            {opp.organisation_name ? (
              <p className="flex items-center gap-2 text-ink-soft">
                <Building2 className="size-4" aria-hidden />
                {opp.is_user_submitted ? (
                  opp.organisation_name
                ) : (
                  <Link href={`/companies/${encodeURIComponent(opp.organisation_name)}`} className="underline-offset-2 hover:text-ink hover:underline">
                    {opp.organisation_name}
                  </Link>
                )}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {hosted && hosted.status === "live" && !expired ? (
                hosted.employer_id === user.id ? (
                  <Link href={`/hiring/${hosted.id}`} className={buttonVariants()}>Manage your post</Link>
                ) : myHosted ? (
                  <Link href={`/applications/direct/${myHosted.id}`} className={buttonVariants()}>View your application</Link>
                ) : (
                  <Link href={`/discover/${opp.id}/apply`} className={buttonVariants()}>Apply on Worksphere</Link>
                )
              ) : null}
              {opp.apply_url && !expired ? (
                <a href={opp.is_user_submitted ? opp.apply_url : `/go/${opp.id}`} target="_blank" rel="noopener" className={buttonVariants()}>
                  Apply on {opp.is_user_submitted ? "the original site" : source?.name ?? "the original site"} <ExternalLink aria-hidden />
                </a>
              ) : null}
              <SaveButton opportunityId={opp.id} initialSaved={Boolean(saved)} withLabel />
              <TrackButton kind={kindForCategory(opp.category)} opportunityId={opp.id} savedId={saved?.id ?? null} />
              {!opp.is_user_submitted ? <ShareButton path={`/jobs/${opp.id}`} title={opp.title} size="md" /> : null}
            </div>
            {!expired ? <AiQuickStart opportunityId={opp.id} freelance={kindForCategory(opp.category) === "freelance"} savedId={saved?.id ?? null} /> : null}
            {!expired && !opp.submitted_by && (opp.apply_url || opp.original_url) ? (
              <LiveCheck
                opportunityId={opp.id}
                checkedAt={opp.liveness_checked_at ?? null}
                result={opp.liveness_result ?? null}
                liveBoard={LIVE_BOARD_SOURCES.includes(source?.key ?? "")}
                boardSeenAt={opp.last_verified_at ?? null}
                listedOn={source?.key === "himalayas" ? "Himalayas" : undefined}
              />
            ) : null}
            {source?.key === "himalayas" ? (
              <p className="mt-1 text-xs font-bold text-ink-soft">
                Job data from{" "}
                <a href="https://himalayas.app" target="_blank" rel="noopener" className="underline hover:text-ink">
                  Himalayas
                </a>
              </p>
            ) : null}
          </header>

          <Card>
            <CardHeader>
              <CardTitle>About this opportunity</CardTitle>
            </CardHeader>
            <CardContent>
              {opp.description ? (
                // Stored as plain text (converted from the source's HTML), so it is safe to render.
                <div className="whitespace-pre-line break-words text-sm leading-relaxed text-ink">{cleanDescription(opp.description)}</div>
              ) : (
                <p className="text-sm text-ink-soft">The source didn&apos;t include a description. See the original listing for details.</p>
              )}
              {skills.length ? (
                <div className="mt-5 border-t border-line pt-4">
                  <p className="mb-2 text-sm font-medium">Skills mentioned</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <li key={s} className="rounded-full border border-line px-2.5 py-0.5 text-xs">
                        {s}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-ink-faint">Picked out automatically from the listing; check the original for the full requirements.</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6">
          <ListingChecks assessment={assessment} />
          <ReachPanel reach={reach} />
          {external ? <ReplyScore stats={reply} company={orgName} /> : null}
          {orgName && referrers ? (
            <ReferralAsk company={orgName} count={referrers} jobTitle={opp.title} opportunityId={opp.id} myName={user.fullName ?? ""} />
          ) : null}
          {orgName ? <QuestionsPanel items={questions} company={orgName} practiceHref="/interview-coach" /> : null}
          <SalaryPanel rows={salaries} role={opp.title} city={(opp.city as string | null) ?? null} />

          {!expired ? <RaiseMatch boost={boost} /> : null}

          <Card>
            <CardHeader>
              <CardTitle>How you match</CardTitle>
              <p className="text-sm text-ink-soft">{match.summary}</p>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {match.factors.map((factor) => {
                  const { icon: Icon, className, label } = FACTOR_ICON[factor.status];
                  return (
                    <li key={factor.key} className="flex gap-2 text-sm">
                      <Icon className={`mt-0.5 size-4 shrink-0 ${className}`} aria-label={label} />
                      <div>
                        <p className="font-medium">{factor.label}</p>
                        <p className="text-ink-soft">{factor.detail}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-4 text-xs text-ink-faint">
                Based on your{" "}
                <Link href="/profile" className="underline">
                  profile
                </Link>
                . Missing details in a listing are never counted against you.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
                {facts
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[120px_1fr] gap-2">
                      <dt className="text-ink-faint">{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>
            </CardContent>
          </Card>

          {employer ? <EmployerPanel facts={employer} statusLabel={(k, st) => statusDef(k, st).label} /> : null}

          <Card>
            <CardHeader>
              <CardTitle>Source</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {opp.is_user_submitted ? (
                <>
                  <p className="text-ink-soft">You added this opportunity. It hasn&apos;t been checked by anyone else.</p>
                  {opp.original_url ? (
                    <a href={opp.original_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-brand-700 hover:underline">
                      Open the link you saved <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                    </a>
                  ) : null}
                  {opp.submitted_by === user.id ? <DeleteSubmitted opportunityId={opp.id} /> : null}
                </>
              ) : (
                <>
                  <p className="text-ink-soft">
                    External listing from <span className="font-medium text-ink">{source?.name ?? "an external source"}</span>. We don&apos;t
                    employ or recruit for this organisation; apply on the original site.
                  </p>
                  {opp.original_url ? (
                    <a href={opp.original_url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 break-all text-brand-700 hover:underline">
                      View the original listing on {source?.name ?? "the source"} <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                    </a>
                  ) : null}
                  <p className="text-xs text-ink-faint">Not verified. Never pay a fee to apply for a job.</p>
                </>
              )}
              {opp.is_user_submitted ? null : (
                <div id="report" className="scroll-mt-24">
                  <ReportForm opportunityId={opp.id} />
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}
