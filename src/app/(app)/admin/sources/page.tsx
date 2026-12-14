import type { Metadata } from "next";
import { SourceEditor } from "@/components/admin/admin-controls";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin · Sources" };

export default async function AdminSources() {
  const db = createAdminClient();
  const [{ data: sources }, { data: logs }] = await Promise.all([
    db.from("opportunity_sources").select("id, key, name, kind, status, config, last_success_at, consecutive_failures, source_permissions(last_reviewed_at, notes)").order("name"),
    db.from("source_sync_logs").select("*").order("started_at", { ascending: false }).limit(200),
  ]);
  return (
    <>
      <PageHeader title="Sources" description="Switch sources on or off and edit their settings (e.g. the employer list for Greenhouse, Lever, Ashby and SmartRecruiters). Changes apply from the next fetch." />
      <div className="space-y-4">
        {(sources ?? []).map((s) => {
          const perm = (Array.isArray(s.source_permissions) ? s.source_permissions[0] : s.source_permissions) as { last_reviewed_at: string | null; notes: string | null } | null;
          const last = (logs ?? []).find((l) => l.source_id === s.id) as Record<string, unknown> | undefined;
          return (
            <Card key={s.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {s.name} <span className="text-xs font-normal text-ink-faint">{s.key} · {s.kind}</span>
                  <span className={s.status === "active" ? "rounded-full bg-success-50 px-2 text-xs text-success-900" : "rounded-full bg-muted px-2 text-xs text-ink-faint"}>{s.status}</span>
                </CardTitle>
                <CardDescription>
                  {s.last_success_at ? `Last successful fetch ${new Date(s.last_success_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "Never fetched successfully"}
                  {s.consecutive_failures ? ` · ${s.consecutive_failures} failures in a row` : ""}
                  {last ? ` · last run: ${String(last.status ?? "")}` : ""}
                  {perm?.last_reviewed_at ? ` · permissions reviewed ${perm.last_reviewed_at}` : " · no permissions review on record"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SourceEditor id={s.id} status={s.status} config={JSON.stringify(s.config ?? {}, null, 2)} />
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
