import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ApplyForm } from "@/components/hiring/apply-form";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { CURRENCIES } from "@/app/(app)/profile/profile-fields";

export const metadata: Metadata = { title: "Apply" };

export default async function ApplyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireOnboardedUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("job_posts")
    .select("id, title, company_name, status, employer_id, cover_letter, accepts_proposals, pay_currency, job_post_questions(id, prompt, kind, required, position)")
    .eq("opportunity_id", id)
    .maybeSingle();
  if (!post) notFound();
  if (post.employer_id === user.id) redirect(`/hiring/${post.id}`);
  const { data: existing } = await supabase.from("hosted_applications").select("id").eq("post_id", post.id).eq("applicant_id", user.id).maybeSingle();
  if (existing) redirect(`/applications/direct/${existing.id}`);

  const { data: docs } = await supabase
    .from("documents")
    .select("name, is_preferred, current_version_id")
    .eq("user_id", user.id)
    .eq("kind", "cv")
    .is("deleted_at", null)
    .not("current_version_id", "is", null)
    .order("updated_at", { ascending: false });
  const cvs = (docs ?? []).map((d) => ({ value: d.current_version_id as string, label: d.name as string }));
  const preferred = (docs ?? []).find((d) => d.is_preferred)?.current_version_id as string | undefined;
  const questions = ((post.job_post_questions ?? []) as { id: string; prompt: string; kind: "text" | "yes_no"; required: boolean; position: number }[]).sort((a, b) => a.position - b.position);

  return (
    <>
      <Link href={`/discover/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to the listing
      </Link>
      <PageHeader title={`Apply: ${post.title}`} description={post.company_name} />
      {post.status !== "live" ? (
        <Alert tone="info">This post isn&apos;t taking applications any more.</Alert>
      ) : (
        <Card>
          <CardContent>
            <ApplyForm
              postId={post.id}
              jobTitle={post.title}
              cvs={cvs}
              preferredCv={preferred ?? null}
              coverLetter={post.cover_letter}
              proposals={post.accepts_proposals}
              questions={questions}
              currencies={CURRENCIES}
              defaultCurrency={post.pay_currency ?? "GBP"}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
