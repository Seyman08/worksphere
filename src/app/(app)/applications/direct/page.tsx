import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Send } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Pill } from "@/components/hiring/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireOnboardedUser } from "@/lib/auth/session";
import { relativeDate } from "@/lib/format";
import { STAGE_FOR_APPLICANT, type Stage } from "@/lib/hiring";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Applied on Worksphere" };

export default async function DirectApplicationsPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const { data: apps } = await supabase
    .from("hosted_applications")
    .select("id, stage, withdrawn_at, created_at, last_message_at, post:job_posts(title, company_name)")
    .eq("applicant_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <>
      <Link href="/applications" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to My Applications
      </Link>
      <PageHeader title="Applied on Worksphere" description="Jobs and projects you applied to inside Worksphere, with messages from the employer." />
      {apps?.length ? (
        <ul className="space-y-3">
          {apps.map((a) => {
            const post = (Array.isArray(a.post) ? a.post[0] : a.post) as { title: string; company_name: string } | null;
            return (
              <li key={a.id}>
                <Link href={`/applications/direct/${a.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-brand-600">
                  <Card className="transition-colors hover:border-brand-500">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{post?.title ?? "Job post"}</p>
                        <p className="text-sm text-ink-soft">{post?.company_name} · applied {relativeDate(a.created_at)}</p>
                      </div>
                      {a.withdrawn_at ? <Pill>Withdrawn</Pill> : <Pill tone={a.stage === "hired" ? "success" : a.stage === "rejected" ? "muted" : "brand"}>{STAGE_FOR_APPLICANT[a.stage as Stage]}</Pill>}
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={Send}
          title="Nothing yet"
          description="Listings marked Worksphere on Discover can be applied to right here."
          action={<Link href="/discover?source=worksphere" className={buttonVariants({ size: "sm" })}>Find Worksphere listings</Link>}
        />
      )}
    </>
  );
}
