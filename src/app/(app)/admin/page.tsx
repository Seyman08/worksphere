import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin" };

function Stat({ label, value, href }: { label: string; value: number | string; href?: string }) {
  const inner = (
    <>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className="rounded-xl border border-line bg-surface p-4 hover:border-brand-200">
      {inner}
    </Link>
  ) : (
    <div className="rounded-xl border border-line bg-surface p-4">{inner}</div>
  );
}

export default async function AdminOverview() {
  const db = createAdminClient();
  const now = new Date().getTime();
  const week = new Date(now - 7 * 86_400_000).toISOString();
  const head = { count: "exact" as const, head: true };
  const [users, newUsers, subs, listings, reports, failedJobs, emailErrors, { data: sources }] = await Promise.all([
    db.from("users").select("id", head),
    db.from("users").select("id", head).gte("created_at", week),
    db.from("subscriptions").select("provider, provider_subscription_id, status, plan:subscription_plans(code)"),
    db.from("opportunities").select("id", head).eq("status", "active"),
    db.from("opportunity_reports").select("id", head).in("status", ["open", "reviewing"]),
    db.from("background_job_logs").select("id", head).eq("status", "failed").gte("queued_at", week),
    db.from("email_integrations").select("id", head).in("status", ["error", "reauth_required"]),
    db.from("opportunity_sources").select("key, name, status, last_success_at, consecutive_failures").order("name"),
  ]);
  const byPlan: Record<string, number> = {};
  let paying = 0;
  for (const s of subs.data ?? []) {
    const code = (Array.isArray(s.plan) ? s.plan[0]?.code : (s.plan as { code: string } | null)?.code) ?? "free";
    byPlan[code] = (byPlan[code] ?? 0) + 1;
    if (s.provider === "stripe" && s.provider_subscription_id && ["active", "trialing", "past_due"].includes(s.status)) paying++;
  }
  const stale = (sources ?? []).filter((s) => s.status === "active" && (s.consecutive_failures > 0 || !s.last_success_at || now - Date.parse(s.last_success_at) > 2 * 86_400_000));

  return (
    <>
      <PageHeader title="Admin overview" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Users" value={users.count ?? 0} href="/admin/users" />
        <Stat label="New this week" value={newUsers.count ?? 0} href="/admin/users" />
        <Stat label="Paying subscribers" value={paying} />
        <Stat label="Plans" value={Object.entries(byPlan).map(([k, v]) => `${k} ${v}`).join(" · ") || "–"} />
        <Stat label="Active listings" value={listings.count ?? 0} />
        <Stat label="Open reports" value={reports.count ?? 0} href="/admin/reports" />
        <Stat label="Failed jobs (7 days)" value={failedJobs.count ?? 0} href="/admin/logs" />
        <Stat label="Inbox connections with errors" value={emailErrors.count ?? 0} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Sources needing attention</CardTitle>
        </CardHeader>
        <CardContent>
          {stale.length ? (
            <ul className="divide-y divide-line text-sm">
              {stale.map((s) => (
                <li key={s.key} className="flex justify-between gap-3 py-2">
                  <Link href="/admin/sources" className="text-brand-700 hover:underline">
                    {s.name}
                  </Link>
                  <span className="text-ink-faint">
                    {s.consecutive_failures ? `${s.consecutive_failures} failed runs` : "no successful run in 2 days"}
                    {s.last_success_at ? ` · last OK ${new Date(s.last_success_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">All active sources fetched successfully in the last two days.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
