import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Sparkles, Star } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { UploadForm } from "@/components/documents/upload-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/entitlements";
import { relativeDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { DOCUMENT_KINDS, type DocumentKind } from "@/lib/validation/documents";

export const metadata: Metadata = { title: "Documents" };

type DocRow = {
  id: string; name: string; kind: DocumentKind; tags: string[]; target_role: string | null; is_preferred: boolean; updated_at: string;
  current: { file_name: string; version_number: number; size_bytes: number; origin: string } | null;
};

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ deleted?: string; kind?: string }> }) {
  const user = await requireOnboardedUser();
  const { deleted, kind } = await searchParams;
  const supabase = await createClient();
  const [{ data, error }, { data: variants }, { data: used }, entitlements] = await Promise.all([
    supabase
      .from("documents")
      .select("id, name, kind, tags, target_role, is_preferred, updated_at, current:document_versions!documents_current_version_fk(file_name, version_number, size_bytes, origin)")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("is_preferred", { ascending: false })
      .order("updated_at", { ascending: false }),
    supabase.from("profile_variants").select("id, name").eq("user_id", user.id).order("name"),
    supabase.rpc("my_storage_bytes"),
    getEntitlements(supabase, user.id),
  ]);
  const docs = ((data ?? []) as unknown as (Omit<DocRow, "current"> & { current: DocRow["current"] | DocRow["current"][] })[]).map((d) => ({
    ...d,
    current: Array.isArray(d.current) ? (d.current[0] ?? null) : d.current,
  }));
  const filter = kind && kind in DOCUMENT_KINDS ? (kind as DocumentKind) : null;
  const shown = filter ? docs.filter((d) => d.kind === filter) : docs;
  const limitMb = entitlements.limits.document_storage_mb ?? 0;
  const usedBytes = Number(used ?? 0);
  const pct = limitMb ? Math.min(100, Math.round((usedBytes / (limitMb * 1024 * 1024)) * 100)) : 0;
  const counts = docs.reduce<Record<string, number>>((m, d) => ((m[d.kind] = (m[d.kind] ?? 0) + 1), m), {});

  return (
    <>
      <PageHeader
        title="Documents"
        description="Your CVs, cover letters, proposals and certificates. Stored privately; only you can open them."
        actions={
          <Link href="/assistant" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Sparkles aria-hidden /> AI drafts
          </Link>
        }
      />
      {deleted ? <Alert tone="success" className="mb-4">Document deleted.</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="min-w-0 space-y-3">
          <nav aria-label="Filter by type" className="flex flex-wrap gap-2 text-sm">
            <Link href="/documents" className={!filter ? "font-medium text-brand-700" : "text-ink-soft hover:text-ink"}>
              All ({docs.length})
            </Link>
            {Object.entries(DOCUMENT_KINDS)
              .filter(([k]) => counts[k])
              .map(([k, l]) => (
                <Link key={k} href={`/documents?kind=${k}`} className={filter === k ? "font-medium text-brand-700" : "text-ink-soft hover:text-ink"}>
                  {l} ({counts[k]})
                </Link>
              ))}
          </nav>
          {error ? (
            <Alert tone="error">We couldn&apos;t load your documents. Refresh to try again.</Alert>
          ) : shown.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
              <FileText className="mx-auto size-8 text-brand-600" aria-hidden />
              <p className="mt-3 font-medium">No documents yet</p>
              <p className="mt-1 text-sm text-ink-soft">Upload your CV to analyse it and attach it to applications. Tailored CVs you approve are saved here too.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {shown.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <Link href={`/documents/${d.id}`} className="font-medium hover:text-brand-700 hover:underline">
                      {d.name}
                    </Link>
                    <p className="text-sm text-ink-soft">
                      {[DOCUMENT_KINDS[d.kind], d.target_role, d.current ? `v${d.current.version_number} · ${d.current.file_name} · ${size(d.current.size_bytes)}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                      {d.is_preferred ? (
                        <span className="inline-flex items-center gap-1 text-brand-700">
                          <Star className="size-3" aria-hidden /> Preferred CV
                        </span>
                      ) : null}
                      {d.current?.origin === "ai_generated" ? <span className="text-brand-700">AI-assisted</span> : null}
                      {d.tags.map((t) => (
                        <span key={t} className="rounded bg-muted px-1.5">
                          {t}
                        </span>
                      ))}
                      <span>Updated {relativeDate(d.updated_at)?.toLowerCase()}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Upload</CardTitle>
            </CardHeader>
            <CardContent>
              <UploadForm variants={variants ?? []} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Storage</CardTitle>
              <CardDescription>
                {size(usedBytes)} of {limitMb >= 1024 ? `${limitMb / 1024} GB` : `${limitMb} MB`} used on the <span className="capitalize">{entitlements.planCode}</span> plan.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
                <div className={`h-full rounded-full ${pct > 90 ? "bg-danger-600" : "bg-brand-600"}`} style={{ width: `${pct}%` }} />
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}
