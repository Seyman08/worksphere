import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn, Lock } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/entitlements";
import { computeInsights, type InsightEvent, type InsightRecord } from "@/lib/insights";
import { STATUSES, type PipelineKind } from "@/lib/pipeline";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Insights" };

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-faint">{hint}</p> : null}
    </div>
  );
}

const rate = (v: number | null) => (v === null ? "–" : `${v}%`);

/** Horizontal bars with the numbers written out, so nothing depends on colour or hover. */
function Bars({ rows, label }: { rows: { label: string; value: number; note?: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2" aria-label={label}>
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[130px_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-ink-soft">{r.label}</span>
          <span className="h-3 rounded bg-muted" aria-hidden>
            <span className="block h-3 rounded bg-brand-600" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="tabular-nums">
            {r.value}
            {r.note ? <span className="text-ink-faint"> · {r.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Funnel({ kind, byStatus }: { kind: PipelineKind; byStatus: Record<string, number> }) {
  return <Bars label="Records by current status" rows={STATUSES[kind].map((s) => ({ label: s.label, value: byStatus[s.value] ?? 0 }))} />;
}

export default async function InsightsPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const [{ data: apps, error }, { data: events }, entitlements] = await Promise.all([
    supabase
      .from("applications")
      .select(
        "id, kind, status, title, organisation_name, created_at, applied_at, proposal_submitted_at, follow_up_at, actual_revenue, budget_currency, opportunity:opportunities(is_user_submitted, source:opportunity_sources!opportunities_primary_source_id_fkey(name))",
      )
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .limit(5000),
    supabase.from("application_events").select("application_id, from_status, to_status, occurred_at").eq("user_id", user.id).eq("event_type", "status_changed").limit(20000),
    getEntitlements(supabase, user.id),
  ]);
  const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
  const records: InsightRecord[] = (apps ?? []).map((a) => {
    const opp = first(a.opportunity as unknown as { is_user_submitted: boolean; source: unknown } | null);
    const src = first(opp?.source as { name: string } | null);
    return {
      ...(a as unknown as Omit<InsightRecord, "source" | "actual_revenue">),
      actual_revenue: a.actual_revenue === null ? null : Number(a.actual_revenue),
      source: !opp ? "Added by you" : opp.is_user_submitted ? "Listing you added" : (src?.name ?? "Other source"),
    };
  });
  const insights = computeInsights(records, (events ?? []) as InsightEvent[]);
  const full = Boolean(entitlements.features.analytics);
  const { employment: emp, freelance: fl } = insights;
  const showEmp = emp.total > 0;
  const showFl = fl.total > 0;

  return (
    <>
      <PageHeader title="Insights" description="How your applications and proposals are going, worked out from what you've tracked. Nothing here is estimated." />
      {error ? <Alert tone="error">We couldn&apos;t load your records. Refresh to try again.</Alert> : null}

      {!showEmp && !showFl ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <ChartColumn className="mx-auto size-8 text-brand-600" aria-hidden />
          <p className="mt-3 font-medium">Nothing to show yet</p>
          <p className="mt-1 text-sm text-ink-soft">
            Track a few <Link href="/applications" className="underline">applications</Link> or{" "}
            <Link href="/freelance" className="underline">freelance projects</Link> and keep their status up to date.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {insights.waiting.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Worth a follow-up</CardTitle>
                <CardDescription>Sent at least two weeks ago, no reply logged and no follow-up date set.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-line text-sm">
                  {insights.waiting.map((w) => (
                    <li key={w.id} className="flex items-center justify-between gap-3 py-2">
                      <Link href={`/${w.kind === "freelance" ? "freelance" : "applications"}/${w.id}`} className="min-w-0 truncate text-brand-700 hover:underline">
                        {[w.title, w.organisation].filter(Boolean).join(" at ")}
                      </Link>
                      <span className="shrink-0 text-ink-faint">{w.days} days</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          {showEmp ? (
            <section className="space-y-4" aria-labelledby="emp-h">
              <h2 id="emp-h" className="text-lg font-semibold">
                Job applications
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Sent" value={String(emp.submitted)} hint={`${emp.total} tracked in total`} />
                <Stat label="Heard back" value={rate(emp.responseRate)} hint={`${emp.heardBack} of ${emp.submitted}`} />
                <Stat label="Reached interview" value={rate(emp.interviewRate)} hint={`${emp.interviews} interview stage${emp.interviews === 1 ? "" : "s"}`} />
                <Stat label="Offers" value={String(emp.offers)} hint={emp.medianDaysToResponse === null ? undefined : `Typical wait for a reply: ${Math.round(emp.medianDaysToResponse)} days`} />
              </div>
              <Card>
                <CardHeader>
                  <CardTitle>Where they are now</CardTitle>
                </CardHeader>
                <CardContent>
                  <Funnel kind="employment" byStatus={emp.byStatus} />
                </CardContent>
              </Card>
            </section>
          ) : null}

          {showFl ? (
            <section className="space-y-4" aria-labelledby="fl-h">
              <h2 id="fl-h" className="text-lg font-semibold">
                Freelance proposals
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Proposals sent" value={String(fl.submitted)} hint={`${fl.total} tracked in total`} />
                <Stat label="Client replied" value={rate(fl.replyRate)} hint={`${fl.replies} of ${fl.submitted}`} />
                <Stat label="Win rate" value={rate(fl.winRate)} hint={`${fl.won} won of ${fl.decided} decided`} />
                <Stat
                  label="Revenue logged"
                  value={fl.revenue.length ? fl.revenue.map((r) => `${r.currency} ${Math.round(r.amount).toLocaleString("en-GB")}`.trim()).join(" + ") : "–"}
                  hint="From “revenue received” on projects"
                />
              </div>
              <Card>
                <CardHeader>
                  <CardTitle>Where they are now</CardTitle>
                </CardHeader>
                <CardContent>
                  <Funnel kind="freelance" byStatus={fl.byStatus} />
                </CardContent>
              </Card>
            </section>
          ) : null}

          {full ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Weekly activity</CardTitle>
                  <CardDescription>Applications and proposals sent each week (last 12 weeks, weeks starting Monday).</CardDescription>
                </CardHeader>
                <CardContent>
                  <Bars
                    label="Sent per week"
                    rows={insights.weeks.map((w) => ({
                      label: new Date(`${w.start}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
                      value: w.submitted,
                      note: w.added ? `${w.added} added` : undefined,
                    }))}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>By source</CardTitle>
                  <CardDescription>Where the things you sent came from, and how often you heard back.</CardDescription>
                </CardHeader>
                <CardContent>
                  {insights.sources.length ? (
                    <Bars label="Sent by source" rows={insights.sources.map((s) => ({ label: s.name, value: s.submitted, note: `${rate(s.rate)} heard back` }))} />
                  ) : (
                    <p className="text-sm text-ink-faint">Nothing sent yet.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : (
            <Alert tone="info">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-4" aria-hidden /> Weekly activity and results by source are part of the Pro and Premium plans.
              </span>
            </Alert>
          )}
        </div>
      )}
    </>
  );
}
