import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { DraftReview } from "@/components/ai/draft-review";
import { AnalyseCv, DeleteDocumentButton, DocumentDetailsForm, PreferredButton, VersionRow } from "@/components/documents/document-controls";
import { NewVersionForm } from "@/components/documents/upload-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { DOCUMENT_KINDS, type DocumentKind } from "@/lib/validation/documents";
import { aiStatus, loadGenerations, loadProfileSkillNames } from "@/server/ai/queries";

export const metadata: Metadata = { title: "Document" };

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ uploaded?: string; exported?: string }> }) {
  const user = await requireOnboardedUser();
  const { id } = await params;
  const { uploaded, exported } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, name, kind, description, tags, target_role, profile_variant_id, is_preferred, current_version_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!doc) notFound();

  const [{ data: versions }, { data: variants }, { data: apps }, { data: usedIn }] = await Promise.all([
    supabase
      .from("document_versions")
      .select("id, version_number, file_name, size_bytes, mime_type, origin, extraction_status, created_at")
      .eq("document_id", id)
      .order("version_number", { ascending: false }),
    supabase.from("profile_variants").select("id, name").eq("user_id", user.id).order("name"),
    supabase.from("applications").select("id, title, organisation_name").eq("user_id", user.id).eq("kind", "employment").is("deleted_at", null).order("updated_at", { ascending: false }).limit(50),
    supabase.from("application_documents").select("application:applications(id, title, organisation_name, kind), version:document_versions!inner(document_id)").eq("version.document_id", id),
  ]);
  const current = (versions ?? []).find((v) => v.id === doc.current_version_id) ?? versions?.[0];
  const isCv = doc.kind === "cv";
  const [status, analyses, skills] = isCv && current
    ? await Promise.all([aiStatus(user.id, "ai_cv"), loadGenerations(user.id, { documentVersionId: current.id, limit: 5 }), loadProfileSkillNames(user.id)])
    : [null, [], []];
  const records = (usedIn ?? []).flatMap((row) => {
    const a = row.application as unknown as { id: string; title: string; organisation_name: string | null; kind: string } | null;
    return a ? [a] : [];
  });

  return (
    <>
      <Link href="/documents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to documents
      </Link>
      {uploaded ? <Alert tone="success" className="mb-4">Uploaded.</Alert> : null}
      {exported ? <Alert tone="success" className="mb-4">Your tailored CV was saved as a Word document and attached to the application.</Alert> : null}

      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-ink-faint">{DOCUMENT_KINDS[doc.kind as DocumentKind]}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{doc.name}</h1>
          {doc.target_role ? <p className="text-ink-soft">For {doc.target_role}</p> : null}
        </div>
        {isCv ? <PreferredButton id={doc.id} preferred={doc.is_preferred} /> : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {isCv && current && status ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="size-4 text-brand-600" aria-hidden /> CV review
                </CardTitle>
                <CardDescription>Finds missing sections and unclear wording, lists the skills it can see, and can compare your CV with a job you&apos;re tracking. Reviews the current version.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {current.extraction_status === "ok" ? (
                  <AnalyseCv versionId={current.id} status={status} applications={(apps ?? []).map((a) => ({ id: a.id, label: [a.title, a.organisation_name].filter(Boolean).join(" at ") }))} />
                ) : (
                  <Alert tone="info">We couldn&apos;t read the text in this file, so it can&apos;t be analysed. Upload a PDF exported from Word or Google Docs, or a .docx.</Alert>
                )}
                {analyses.map((g) => (
                  <DraftReview key={g.id} gen={g} profileSkills={skills} />
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Versions</CardTitle>
              <CardDescription>Older versions are kept, so you can see exactly what you sent each time.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="divide-y divide-line">
                {(versions ?? []).map((v) => (
                  <VersionRow
                    key={v.id}
                    isCurrent={v.id === current?.id}
                    canDelete={(versions ?? []).length > 1}
                    version={{ ...v, size: size(v.size_bytes), created: fmt(v.created_at), mime_type: v.mime_type ?? "" }}
                  />
                ))}
              </ul>
              <NewVersionForm documentId={doc.id} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <DocumentDetailsForm doc={{ ...doc, tags: doc.tags ?? [] }} variants={variants ?? []} />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Used in</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              {records.length ? (
                <ul className="space-y-1">
                  {records.map((a) => (
                    <li key={a.id}>
                      <Link href={`/${a.kind === "freelance" ? "freelance" : "applications"}/${a.id}`} className="text-brand-700 hover:underline">
                        {[a.title, a.organisation_name].filter(Boolean).join(" at ")}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-faint">Not attached to any application yet. Attach it from an application&apos;s page.</p>
              )}
            </CardContent>
          </Card>
          <DeleteDocumentButton id={doc.id} />
        </aside>
      </div>
    </>
  );
}
