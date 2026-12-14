import type { Metadata } from "next";
import Link from "next/link";
import { ReportControls } from "@/components/admin/admin-controls";
import { PageHeader } from "@/components/app/page-header";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin · Reports" };

export default async function AdminReports() {
  const db = createAdminClient();
  const { data } = await db
    .from("opportunity_reports")
    .select("id, reason, details, created_at, opportunity:opportunities(id, title, organisation_name, status)")
    .in("status", ["open", "reviewing"])
    .order("created_at", { ascending: true })
    .limit(100);
  return (
    <>
      <PageHeader title="Listing reports" description="Oldest first. Removing a listing hides it for everyone and closes every report on it." />
      {(data ?? []).length === 0 ? (
        <p className="text-sm text-ink-soft">No open reports.</p>
      ) : (
        <ul className="space-y-3">
          {(data ?? []).map((r) => {
            const opp = (Array.isArray(r.opportunity) ? r.opportunity[0] : r.opportunity) as { id: string; title: string; organisation_name: string | null; status: string } | null;
            return (
              <li key={r.id} className="space-y-2 rounded-xl border border-line bg-surface p-4 text-sm">
                <p>
                  <span className="rounded-full bg-danger-50 px-2 py-0.5 text-xs font-medium text-danger-900">{r.reason.replace("_", " ")}</span>{" "}
                  <span className="text-ink-faint">{new Date(r.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>
                </p>
                {opp ? (
                  <Link href={`/discover/${opp.id}`} className="font-medium text-brand-700 hover:underline">
                    {[opp.title, opp.organisation_name].filter(Boolean).join(" at ")}
                  </Link>
                ) : (
                  <p className="text-ink-faint">Listing deleted</p>
                )}
                {opp && opp.status !== "active" ? <p className="text-xs text-ink-faint">Listing status: {opp.status}</p> : null}
                {r.details ? <p className="whitespace-pre-line text-ink-soft">{r.details}</p> : null}
                <ReportControls reportId={r.id} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
