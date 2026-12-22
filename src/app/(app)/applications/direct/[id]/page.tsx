import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { WithdrawButton } from "@/components/hiring/applicant-controls";
import { MessageThread } from "@/components/hiring/message-thread";
import { Celebrate } from "@/components/motion/celebrate";
import { Pill } from "@/components/hiring/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { formatDate, formatPay } from "@/lib/format";
import { STAGE_FOR_APPLICANT, type Stage } from "@/lib/hiring";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your application" };

const STEPS: Stage[] = ["new", "shortlisted", "interview", "offer", "hired"];

export default async function DirectApplicationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const user = await requireOnboardedUser();
  const { id } = await params;
  const { sent } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: app } = await supabase
    .from("hosted_applications")
    .select("*, post:job_posts(title, company_name, opportunity_id)")
    .eq("id", id)
    .eq("applicant_id", user.id)
    .maybeSingle();
  if (!app) notFound();
  const post = (Array.isArray(app.post) ? app.post[0] : app.post) as { title: string; company_name: string; opportunity_id: string | null } | null;

  await supabase.rpc("mark_hosted_messages_read", { p_app: id });
  const { data: messages } = await supabase.from("hosted_messages").select("id, sender_id, body, created_at").eq("application_id", id).order("created_at");
  const company = post?.company_name ?? "Employer";
  const reached = STEPS.indexOf(app.stage as Stage);

  return (
    <>
      <Link href="/applications/direct" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Applied on Worksphere
      </Link>
      <PageHeader
        title={post?.title ?? "Your application"}
        description={`${company} · applied ${formatDate(app.created_at)}`}
        actions={app.withdrawn_at ? <Pill>Withdrawn</Pill> : <Pill tone={app.stage === "hired" ? "success" : app.stage === "rejected" ? "muted" : "brand"}>{STAGE_FOR_APPLICANT[app.stage as Stage]}</Pill>}
      />
      <div className="space-y-6">
        {sent ? <Celebrate /> : null}
        {sent ? <Alert tone="success" className="animate-pop-in">Application sent. It&apos;s also in your tracker, and we&apos;ll tell you when {company} replies.</Alert> : null}

        {!app.withdrawn_at && app.stage !== "rejected" ? (
          <Card>
            <CardContent>
              <ol className="flex flex-wrap gap-2 text-sm" aria-label="Progress">
                {STEPS.map((s, i) => (
                  <li key={s} aria-current={i === reached ? "step" : undefined}
                    className={`rounded-full px-3 py-1 ${i <= reached ? "bg-brand-600 text-white" : "bg-muted text-ink-soft"}`}>
                    {STAGE_FOR_APPLICANT[s]}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ) : app.stage === "rejected" ? (
          <Alert tone="info">{company} decided not to go ahead this time. Keep going: there are more listings on Discover.</Alert>
        ) : null}

        <Card>
          <CardHeader><CardTitle>Messages with {company}</CardTitle></CardHeader>
          <CardContent>
            <MessageThread
              appId={id}
              placeholder={`Write to ${company}`}
              messages={(messages ?? []).map((m) => ({ id: m.id, mine: m.sender_id === user.id, author: m.sender_id === user.id ? "You" : company, body: m.body, at: m.created_at }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>What you sent</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>{app.cv_file_name ? <>CV: <a href={`/api/hiring/cv/${id}`} className="text-brand-700 hover:underline">{app.cv_file_name}</a></> : "No CV attached."}</p>
            {app.cover_letter ? <div><p className="font-medium">Cover letter</p><p className="mt-1 whitespace-pre-wrap text-ink-soft">{app.cover_letter}</p></div> : null}
            {app.proposal_amount !== null ? (
              <p>Proposal: {formatPay(Number(app.proposal_amount), null, app.proposal_currency, "project")}{app.proposal_days ? `, ${app.proposal_days} days` : ""}</p>
            ) : null}
            {post?.opportunity_id ? <Link href={`/discover/${post.opportunity_id}`} className="inline-block text-brand-700 hover:underline">See the listing</Link> : null}
          </CardContent>
        </Card>

        {!app.withdrawn_at && app.stage !== "hired" && app.stage !== "rejected" ? <WithdrawButton appId={id} /> : null}
      </div>
    </>
  );
}
