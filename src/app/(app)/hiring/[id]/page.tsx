import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Star } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Celebrate } from "@/components/motion/celebrate";
import { ClosePost, DeleteDraft, PayToPublish, SubmitForReview } from "@/components/hiring/post-actions";
import { PostForm } from "@/components/hiring/post-form";
import { Pill, PostStatusBadge } from "@/components/hiring/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { COUNTRIES } from "@/lib/countries";
import { formatDate, relativeDate } from "@/lib/format";
import { STAGES, STAGE_KEYS, paymentsConfigured, postPrice, type PostFormValues, type Stage } from "@/lib/hiring";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { visitorCurrency } from "@/server/location";
import { activateFromSessionId } from "@/server/hiring/payment";
import { CURRENCIES } from "@/app/(app)/profile/profile-fields";

export const metadata: Metadata = { title: "Post" };

export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; cancelled?: string; stage?: string }> }) {
  const user = await requireOnboardedUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  // Back from Stripe: check the payment with Stripe and publish straight away.
  if (sp.paid) await activateFromSessionId(createAdminClient(), sp.paid, id);

  const supabase = await createClient();
  const { data: post } = await supabase.from("job_posts").select("*, job_post_questions(prompt, kind, required, position)").eq("id", id).maybeSingle();
  if (!post || post.employer_id !== user.id) notFound();

  const stageFilter = STAGE_KEYS.includes(sp.stage as Stage) ? (sp.stage as Stage) : null;
  const { data: apps } = await supabase
    .from("hosted_applications")
    .select("id, stage, rating, withdrawn_at, created_at, last_message_at, applicant_snapshot")
    .eq("post_id", id)
    .order("created_at", { ascending: false });
  const all = apps ?? [];
  const shown = stageFilter ? all.filter((a) => a.stage === stageFilter) : all;
  const counts = Object.fromEntries(STAGE_KEYS.map((s) => [s, all.filter((a) => a.stage === s).length]));

  const editable = post.status === "draft" || post.status === "rejected";
  const price = postPrice(await visitorCurrency(user.id));
  const questions = ((post.job_post_questions ?? []) as { prompt: string; kind: "text" | "yes_no"; required: boolean; position: number }[]).sort((a, b) => a.position - b.position);
  const initial: PostFormValues = {
    title: post.title, category: post.category, company_name: post.company_name, company_website: post.company_website ?? "",
    description: post.description ?? "", arrangement: post.arrangement, country: post.country ?? "", location_text: post.location_text ?? "",
    pay_min: post.pay_min === null ? "" : String(Number(post.pay_min)), pay_max: post.pay_max === null ? "" : String(Number(post.pay_max)),
    pay_currency: post.pay_currency ?? "", pay_period: post.pay_period ?? "", deadline: post.deadline ?? "",
    cover_letter: post.cover_letter, accepts_proposals: post.accepts_proposals,
    questions: questions.map((q) => ({ prompt: q.prompt, kind: q.kind, required: q.required })),
  };

  return (
    <>
      <Link href="/hiring" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Hiring
      </Link>
      <PageHeader title={post.title} description={post.company_name} actions={<PostStatusBadge status={post.status} />} />

      <div className="space-y-6">
        {sp.paid && post.status === "live" ? <><Celebrate /><Alert tone="success" className="animate-pop-in">Payment received. Your post is live.</Alert></> : null}
        {sp.paid && post.status !== "live" ? <Alert tone="info">We&apos;re confirming your payment. Refresh in a minute.</Alert> : null}
        {sp.cancelled ? <Alert tone="info">Payment cancelled. Nothing was charged.</Alert> : null}

        <Card>
          <CardContent className="space-y-3">
            {post.status === "draft" ? (
              <>
                <p className="text-sm">When it&apos;s ready, send it for review. Our team checks every post before it can go live (usually within a day).</p>
                <div className="flex flex-wrap items-start gap-4"><SubmitForReview postId={post.id} /><DeleteDraft postId={post.id} /></div>
              </>
            ) : post.status === "rejected" ? (
              <>
                <Alert tone="warning"><strong>Changes needed:</strong> {post.review_note}</Alert>
                <p className="text-sm">Edit the post below, save, then send it for review again.</p>
                <div className="flex flex-wrap items-start gap-4"><SubmitForReview postId={post.id} /><DeleteDraft postId={post.id} /></div>
              </>
            ) : post.status === "pending_review" ? (
              <p className="text-sm">Our team is checking your post. We&apos;ll tell you as soon as it&apos;s approved (usually within a day).</p>
            ) : post.status === "approved" ? (
              <>
                {paymentsConfigured() ? (
                  <>
                    <p className="text-sm">Approved. Pay {price.label} to publish it on Discover for {price.days} days.</p>
                    <PayToPublish postId={post.id} price={price.label} enabled />
                  </>
                ) : (
                  <p className="text-sm">Approved. Our team is publishing it now. Posting is free for now.</p>
                )}
              </>
            ) : post.status === "live" ? (
              <>
                <p className="text-sm">Live until {formatDate(post.live_until)}. People can find it on Discover and apply here.</p>
                <div className="flex flex-wrap items-center gap-4">
                  {post.opportunity_id ? (
                    <Link href={`/discover/${post.opportunity_id}`} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
                      See it as applicants do <ExternalLink className="size-3.5" aria-hidden />
                    </Link>
                  ) : null}
                  <ClosePost postId={post.id} />
                </div>
              </>
            ) : (
              <p className="text-sm">This post is {post.status === "closed" ? "closed" : "expired"} and no longer takes applications. You can still see its applicants.</p>
            )}
          </CardContent>
        </Card>

        {editable ? (
          <Card>
            <CardHeader><CardTitle>Edit post</CardTitle></CardHeader>
            <CardContent>
              <PostForm postId={post.id} initial={initial} countries={COUNTRIES.map((c) => ({ value: c.code, label: c.name }))} currencies={CURRENCIES} />
            </CardContent>
          </Card>
        ) : null}

        {!editable ? (
          <Card>
            <CardHeader><CardTitle>Applicants ({all.length})</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <nav aria-label="Filter by stage" className="flex flex-wrap gap-1.5 text-sm">
                <Link href={`/hiring/${id}`} className={`rounded-full border px-3 py-1 ${!stageFilter ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-muted"}`}>All {all.length}</Link>
                {STAGE_KEYS.map((s) => (
                  <Link key={s} href={`/hiring/${id}?stage=${s}`} className={`rounded-full border px-3 py-1 ${stageFilter === s ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-muted"}`}>
                    {STAGES[s]} {counts[s]}
                  </Link>
                ))}
              </nav>
              {shown.length ? (
                <ul className="divide-y divide-line">
                  {shown.map((a) => {
                    const snap = (a.applicant_snapshot ?? {}) as { name?: string; headline?: string | null; location?: string | null };
                    return (
                      <li key={a.id}>
                        <Link href={`/hiring/${id}/applicants/${a.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-muted/50">
                          <div className="min-w-0">
                            <p className="font-medium text-ink">{snap.name ?? "Applicant"}</p>
                            <p className="text-sm text-ink-soft">{[snap.headline, snap.location].filter(Boolean).join(" · ") || "No headline"}</p>
                          </div>
                          <div className="flex items-center gap-2 text-sm text-ink-soft">
                            {a.rating ? <span className="inline-flex items-center gap-0.5"><Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />{a.rating}</span> : null}
                            <span>{relativeDate(a.created_at)}</span>
                            {a.withdrawn_at ? <Pill>Withdrew</Pill> : <Pill tone={a.stage === "rejected" ? "muted" : a.stage === "hired" ? "success" : "brand"}>{STAGES[a.stage as Stage]}</Pill>}
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-ink-soft">{all.length ? "No applicants at this stage." : post.status === "live" ? "No applicants yet. We'll tell you when someone applies." : "No applicants."}</p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
