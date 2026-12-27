import { LocalTime } from "@/components/motion/local-time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bell, ExternalLink, History, Paperclip, Sparkles } from "lucide-react";
import { ReminderForm } from "@/components/reminders/reminder-form";
import { ReminderItem } from "@/components/reminders/reminder-item";
import { toReminderView } from "@/components/reminders/to-view";
import { AiPanel } from "@/components/ai/ai-panel";
import { DraftReview } from "@/components/ai/draft-review";
import { Attachments } from "@/components/documents/attachments";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { formatDate, formatPay, relativeDate } from "@/lib/format";
import { KIND_META, statusDef, type PipelineKind } from "@/lib/pipeline";
import { followUpMessage, waitingSince } from "@/lib/follow-up";
import { FollowUpCard } from "./follow-up-card";
import { createClient } from "@/lib/supabase/server";
import { aiStatus, loadGenerations } from "@/server/ai/queries";
import { loadRecord } from "@/server/pipeline";
import { loadReminders } from "@/server/reminders/queries";
import { StatusBadge } from "./status-badge";
import { QuestionsForm } from "@/components/trust/trust-forms";
import { AddEventForm, Communications, DeleteRecordButton, EditPanel, Interviews, StatusControl } from "./workspace-panels";


export async function RecordWorkspace({ kind, params, searchParams }: { kind: PipelineKind; params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const user = await requireOnboardedUser();
  const { id } = await params;
  const { created } = await searchParams;
  const data = await loadRecord(user.id, id);
  if (!data || data.record.kind !== kind) notFound();
  const { record: r, events, communications } = data;
  const meta = KIND_META[kind];
  const now = new Date().getTime();

  const supabase = await createClient();
  const [reminders, ai, drafts, { data: variants }, { data: attachedRows }, { data: libraryRows }] = await Promise.all([
    loadReminders(user.id, { applicationId: r.id }),
    aiStatus(user.id, kind === "employment" ? "ai_cv" : "ai_proposals"),
    loadGenerations(user.id, { applicationId: r.id, limit: 10 }),
    supabase.from("profile_variants").select("id, name, is_default").eq("user_id", user.id).order("name"),
    supabase
      .from("application_documents")
      .select("purpose, version:document_versions(id, file_name, document:documents(id, name))")
      .eq("application_id", r.id)
      .order("attached_at"),
    supabase
      .from("documents")
      .select("name, kind, current:document_versions!documents_current_version_fk(id, version_number)")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("is_preferred", { ascending: false })
      .order("updated_at", { ascending: false }),
  ]);
  const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
  const attached = (attachedRows ?? []).flatMap((row) => {
    const v = first(row.version as unknown as { id: string; file_name: string; document: unknown } | null);
    const d = first(v?.document as { id: string; name: string } | null);
    return v && d ? [{ versionId: v.id, fileName: v.file_name, documentId: d.id, name: d.name, purpose: row.purpose as string }] : [];
  });
  const library = (libraryRows ?? []).flatMap((row) => {
    const c = first(row.current as unknown as { id: string; version_number: number } | null);
    return c ? [{ versionId: c.id, version: c.version_number, name: row.name as string, kind: row.kind as string }] : [];
  });

  // Waiting 5+ days for a reply? Offer a ready follow-up message.
  const since = waitingSince({ kind, status: r.status, applied_at: r.applied_at ?? null, proposal_submitted_at: r.proposal_submitted_at ?? null });
  const waitedDays = since ? Math.floor((new Date().getTime() - new Date(since).getTime()) / 86_400_000) : 0;
  const followUp =
    since && waitedDays >= 5
      ? {
          days: waitedDays,
          ...followUpMessage({
            kind,
            status: r.status,
            title: r.title,
            organisation_name: r.organisation_name ?? null,
            contact_name: r.contact_name ?? null,
            applied_at: r.applied_at ?? null,
            proposal_submitted_at: r.proposal_submitted_at ?? null,
            your_name: user.fullName,
          }),
        }
      : null;

  const facts: [string, React.ReactNode][] =
    kind === "employment"
      ? [
          ["Employer", r.organisation_name],
          ["Applied", r.applied_at ? formatDate(r.applied_at) : null],
          ["Follow up", r.follow_up_at ? <LocalTime iso={r.follow_up_at} /> : null],
          ["Salary expectation", formatPay(r.salary_expectation, null, r.salary_currency)],
          ["Contact", [r.contact_name, r.contact_email].filter(Boolean).join(" · ") || null],
          ["Outcome", r.outcome],
        ]
      : [
          ["Client", r.organisation_name],
          ["Client's budget", formatPay(r.original_budget, null, r.budget_currency, r.payment_model === "hourly" ? "hour" : null)],
          ["Your quote", formatPay(r.proposed_budget, null, r.budget_currency, r.payment_model === "hourly" ? "hour" : null)],
          ["Duration", r.estimated_duration],
          ["Proposal sent", r.proposal_submitted_at ? formatDate(r.proposal_submitted_at) : null],
          ["Follow up", r.follow_up_at ? <LocalTime iso={r.follow_up_at} /> : null],
          ["Contact", [r.contact_name, r.contact_email].filter(Boolean).join(" · ") || null],
          ["Revenue received", formatPay(r.actual_revenue, null, r.budget_currency)],
          ["Outcome", r.outcome],
        ];

  return (
    <>
      <Link href={meta.base} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to {meta.title}
      </Link>
      {created ? <Alert tone="success" className="mb-4">Created. Keep this page updated as things move.</Alert> : null}

      <header className="mb-6 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge kind={kind} status={r.status} />
          {r.custom_stage ? <span className="text-sm text-brand-700">{r.custom_stage}</span> : null}
          <span className="text-xs text-ink-faint">Updated {relativeDate(r.updated_at)?.toLowerCase()}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{r.title}</h1>
        {r.organisation_name ? <p className="text-ink-soft">{r.organisation_name}</p> : null}
        <div className="flex flex-wrap gap-3 pt-1 text-sm">
          {r.application_url ? (
            <a href={r.application_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
              {kind === "employment" ? "Application page" : "Project page"} <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : null}
          {r.opportunity_id ? (
            <Link href={`/discover/${r.opportunity_id}`} className="text-brand-700 hover:underline">
              Original listing
            </Link>
          ) : null}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {followUp ? (
            <Card id="follow-up" className="scroll-mt-24">
              <CardHeader>
                <CardTitle>Follow up</CardTitle>
                <CardDescription>
                  It&apos;s been {followUp.days} days with no reply. A short, polite message often gets one. Here&apos;s one ready to send.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FollowUpCard subject={followUp.subject} body={followUp.body} email={r.contact_email ?? null} />
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>{kind === "employment" ? "Interviews" : "Calls and meetings"}</CardTitle>
            </CardHeader>
            <CardContent>
              <Interviews id={r.id} kind={kind} interviews={r.interview_details} />
            </CardContent>
          </Card>

          {kind === "employment" && r.organisation_name && ["assessment", "interview", "offer", "rejected"].includes(r.status) ? (
            <Card>
              <CardHeader>
                <CardTitle>Help the next person</CardTitle>
                <CardDescription>
                  Share the questions {r.organisation_name} asked you. They appear on the company page without your name, and the interview coach uses them.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <QuestionsForm company={r.organisation_name} role={r.title} applicationId={r.id} compact />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Messages</CardTitle>
              <CardDescription>Emails, calls and messages with the {kind === "employment" ? "employer" : "client"}. Connecting Gmail or Outlook to do this automatically comes later.</CardDescription>
            </CardHeader>
            <CardContent>
              <Communications id={r.id} items={communications} />
            </CardContent>
          </Card>

          <Card id="ai" className="scroll-mt-24">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-brand-600" aria-hidden /> AI assistant
              </CardTitle>
              <CardDescription>
                {kind === "employment" ? "Tailor your CV, draft a cover letter or prepare for interviews" : "Draft a proposal or prepare for the client call"}, using only what&apos;s in your profile.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AiPanel applicationId={r.id} kind={kind} variants={variants ?? []} status={ai} />
              {drafts.map((g) => (
                <DraftReview key={g.id} gen={g} />
              ))}
            </CardContent>
          </Card>

          {kind === "employment" && r.cover_letter ? (
            <Card>
              <CardHeader>
                <CardTitle>Cover letter</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm">{r.cover_letter}</p>
              </CardContent>
            </Card>
          ) : null}
          {kind === "freelance" && (r.description || r.deliverables.length || r.proposal_content) ? (
            <Card>
              <CardHeader>
                <CardTitle>Project and proposal</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {r.description ? <p className="whitespace-pre-line">{r.description}</p> : null}
                {r.deliverables.length ? (
                  <div>
                    <p className="mb-1 font-medium">Deliverables</p>
                    <ul className="list-disc space-y-0.5 pl-5">
                      {r.deliverables.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {r.proposal_content ? (
                  <div>
                    <p className="mb-1 font-medium">Your proposal</p>
                    <p className="whitespace-pre-line rounded-lg bg-muted p-3">{r.proposal_content}</p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {r.notes ? (
            <Card>
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm">{r.notes}</p>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <EditPanel kind={kind} record={r as unknown as Record<string, unknown> & { id: string }} />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardContent className="space-y-4">
              <StatusControl id={r.id} kind={kind} status={r.status} />
              <dl className="space-y-2 text-sm">
                {facts
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[110px_1fr] gap-2">
                      <dt className="text-ink-faint">{k}</dt>
                      <dd className="break-words">{v}</dd>
                    </div>
                  ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4" aria-hidden /> Timeline
              </CardTitle>
              <CardDescription>A permanent record of what happened. Entries can&apos;t be edited.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AddEventForm id={r.id} kind={kind} />
              <ol className="relative space-y-4 border-l border-line pl-4">
                {events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-surface bg-brand-500" aria-hidden />
                    <p className="font-medium">
                      {e.event_type === "status_changed" && e.to_status
                        ? `${e.from_status ? `${statusDef(kind, e.from_status).label} → ` : ""}${statusDef(kind, e.to_status).label}`
                        : e.event_type === "created"
                          ? `Created as ${statusDef(kind, e.to_status ?? "").label}`
                          : e.title}
                    </p>
                    {e.detail ? <p className="whitespace-pre-line text-ink-soft">{e.detail}</p> : null}
                    <p className="text-xs text-ink-faint">
                      <LocalTime iso={e.occurred_at} />
                      {e.origin === "system" ? " · automatic" : ""}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Paperclip className="size-4" aria-hidden /> Documents sent
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Attachments applicationId={r.id} attached={attached} library={library} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="size-4" aria-hidden /> Reminders
              </CardTitle>
              <CardDescription>The follow-up date and interviews above create reminders automatically.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {reminders.length ? (
                <ul className="divide-y divide-line">
                  {reminders.map((rem) => (
                    <ReminderItem key={rem.id} r={toReminderView(rem, now, false)} />
                  ))}
                </ul>
              ) : null}
              <ReminderForm applicationId={r.id} compact />
            </CardContent>
          </Card>

          <DeleteRecordButton id={r.id} noun={meta.noun} />
        </aside>
      </div>
    </>
  );
}
