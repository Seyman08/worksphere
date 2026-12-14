import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin · Logs" };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "medium" }) : "–");

export default async function AdminLogs() {
  const db = createAdminClient();
  const [{ data: jobs }, { data: audit }] = await Promise.all([
    db.from("background_job_logs").select("id, queue, job_name, status, attempts, error_message, result, queued_at, finished_at").order("queued_at", { ascending: false }).limit(100),
    db.from("audit_logs").select("id, actor_id, action, entity_type, entity_id, metadata, created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <>
      <PageHeader title="Logs" description="Scheduled jobs and the audit trail of sensitive actions (latest 100 each)." />
      <Card>
        <CardHeader>
          <CardTitle>Scheduled jobs</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-ink-faint">
              <tr>
                <th className="py-1 pr-3 font-medium">Started</th>
                <th className="py-1 pr-3 font-medium">Job</th>
                <th className="py-1 pr-3 font-medium">Status</th>
                <th className="py-1 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(jobs ?? []).map((j) => (
                <tr key={j.id} className="align-top">
                  <td className="whitespace-nowrap py-1.5 pr-3">{fmt(j.queued_at)}</td>
                  <td className="py-1.5 pr-3">{j.job_name}</td>
                  <td className={j.status === "failed" ? "py-1.5 pr-3 font-medium text-danger-600" : "py-1.5 pr-3"}>{j.status}</td>
                  <td className="max-w-md break-words py-1.5 text-xs text-ink-soft">{j.error_message ?? (j.result ? JSON.stringify(j.result).slice(0, 300) : "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(jobs ?? []).length === 0 ? <p className="text-sm text-ink-faint">No scheduled jobs have run yet.</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Audit log</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-ink-faint">
              <tr>
                <th className="py-1 pr-3 font-medium">When</th>
                <th className="py-1 pr-3 font-medium">Action</th>
                <th className="py-1 pr-3 font-medium">Target</th>
                <th className="py-1 font-medium">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(audit ?? []).map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="whitespace-nowrap py-1.5 pr-3">{fmt(a.created_at)}</td>
                  <td className="py-1.5 pr-3">{a.action}</td>
                  <td className="py-1.5 pr-3 text-xs text-ink-soft">{[a.entity_type, a.entity_id].filter(Boolean).join(" ")}</td>
                  <td className="py-1.5 text-xs text-ink-faint">{a.actor_id ?? "system"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </>
  );
}
