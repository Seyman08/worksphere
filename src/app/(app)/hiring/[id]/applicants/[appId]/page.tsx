import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Mail, Phone } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { NoteForm, RatingPicker, StagePicker } from "@/components/hiring/applicant-controls";
import { MessageThread } from "@/components/hiring/message-thread";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { formatDate, formatPay } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Applicant" };

type Snapshot = {
  name?: string; email?: string; headline?: string | null; location?: string | null; phone?: string | null;
  summary?: string | null; years_experience?: number | null; career_level?: string | null; skills?: string[];
};
type Answer = { question_id: string; prompt: string; kind: string; answer: string };

export default async function ApplicantPage({ params }: { params: Promise<{ id: string; appId: string }> }) {
  const user = await requireOnboardedUser();
  const { id, appId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(appId)) notFound();

  const supabase = await createClient();
  const { data: app } = await supabase
    .from("hosted_applications")
    .select("*, post:job_posts(id, title, employer_id, company_name)")
    .eq("id", appId)
    .eq("post_id", id)
    .maybeSingle();
  const post = (Array.isArray(app?.post) ? app.post[0] : app?.post) as { id: string; title: string; employer_id: string; company_name: string } | undefined;
  if (!app || !post || post.employer_id !== user.id) notFound();

  await supabase.rpc("mark_hosted_messages_read", { p_app: appId });
  const [{ data: messages }, { data: notes }] = await Promise.all([
    supabase.from("hosted_messages").select("id, sender_id, body, created_at").eq("application_id", appId).order("created_at"),
    supabase.from("hosted_application_notes").select("id, body, created_at").eq("application_id", appId).order("created_at", { ascending: false }),
  ]);

  const s = (app.applicant_snapshot ?? {}) as Snapshot;
  const answers = (app.answers ?? []) as Answer[];
  const name = s.name ?? "Applicant";

  return (
    <>
      <Link href={`/hiring/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to {post.title}
      </Link>
      <PageHeader title={name} description={[s.headline, s.location].filter(Boolean).join(" · ") || undefined} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Stage</CardTitle></CardHeader>
            <CardContent><StagePicker appId={appId} stage={app.stage} disabled={Boolean(app.withdrawn_at)} /></CardContent>
          </Card>

          {app.cover_letter ? (
            <Card>
              <CardHeader><CardTitle>Cover letter</CardTitle></CardHeader>
              <CardContent><p className="whitespace-pre-wrap text-sm">{app.cover_letter}</p></CardContent>
            </Card>
          ) : null}

          {app.proposal_amount !== null ? (
            <Card>
              <CardHeader><CardTitle>Proposal</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p><strong>{formatPay(Number(app.proposal_amount), null, app.proposal_currency, "project")}</strong>{app.proposal_days ? `, delivered in ${app.proposal_days} day${app.proposal_days === 1 ? "" : "s"}` : ""}</p>
                {app.proposal_text ? <p className="whitespace-pre-wrap">{app.proposal_text}</p> : null}
              </CardContent>
            </Card>
          ) : null}

          {answers.length ? (
            <Card>
              <CardHeader><CardTitle>Answers</CardTitle></CardHeader>
              <CardContent>
                <dl className="space-y-3 text-sm">
                  {answers.map((a) => (
                    <div key={a.question_id}>
                      <dt className="font-medium">{a.prompt}</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap text-ink-soft">{a.kind === "yes_no" ? (a.answer === "yes" ? "Yes" : a.answer === "no" ? "No" : "No answer") : a.answer || "No answer"}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader><CardTitle>Messages</CardTitle></CardHeader>
            <CardContent>
              <MessageThread
                appId={appId}
                placeholder={`Write to ${name}`}
                messages={(messages ?? []).map((m) => ({ id: m.id, mine: m.sender_id === user.id, author: m.sender_id === user.id ? "You" : name, body: m.body, at: m.created_at }))}
              />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Contact</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {s.email ? <a href={`mailto:${s.email}`} className="flex items-center gap-2 break-all text-brand-700 hover:underline"><Mail className="size-4 shrink-0" aria-hidden />{s.email}</a> : null}
              {s.phone ? <a href={`tel:${s.phone}`} className="flex items-center gap-2 text-brand-700 hover:underline"><Phone className="size-4 shrink-0" aria-hidden />{s.phone}</a> : null}
              {app.cv_version_id ? (
                <a href={`/api/hiring/cv/${appId}`} className="flex items-center gap-2 text-brand-700 hover:underline"><Download className="size-4 shrink-0" aria-hidden />{app.cv_file_name ?? "CV"}</a>
              ) : <p className="text-ink-soft">No CV attached.</p>}
              <p className="text-ink-faint">Applied {formatDate(app.created_at)}{app.withdrawn_at ? `, withdrew ${formatDate(app.withdrawn_at)}` : ""}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Profile</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {s.summary ? <p className="whitespace-pre-wrap">{s.summary}</p> : <p className="text-ink-soft">No summary.</p>}
              {s.years_experience !== null && s.years_experience !== undefined ? <p>{Number(s.years_experience)} years&apos; experience{s.career_level ? ` · ${s.career_level}` : ""}</p> : null}
              {s.skills?.length ? (
                <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
                  {s.skills.map((k) => <li key={k} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{k}</li>)}
                </ul>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Your rating and notes</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-ink-faint">Only you can see these.</p>
              <RatingPicker appId={appId} rating={app.rating} />
              <NoteForm appId={appId} />
              {notes?.length ? (
                <ul className="space-y-2 text-sm">
                  {notes.map((n) => (
                    <li key={n.id} className="rounded-lg bg-muted p-2">
                      <p className="whitespace-pre-wrap">{n.body}</p>
                      <p className="mt-1 text-xs text-ink-faint">{formatDate(n.created_at)}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}
