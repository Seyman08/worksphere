import type { Metadata } from "next";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { CleanUpButton, EmailReview } from "@/components/email/email-controls";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { CLASSIFICATION_LABELS, SUGGESTED_STATUS, type Classification } from "@/lib/email-intel";
import { statusDef, type PipelineKind } from "@/lib/pipeline";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Job emails" };

const TABS = [
  ["review", "To review"],
  ["linked", "Linked"],
  ["dismissed", "Dismissed"],
] as const;
const TONE: Record<Classification, string> = {
  interview_invite: "bg-brand-50 text-brand-700",
  assessment: "bg-warning-50 text-warning-900",
  offer: "bg-success-50 text-success-900",
  rejection: "bg-danger-50 text-danger-900",
  follow_up: "bg-muted text-ink-soft",
  general: "bg-muted text-ink-faint",
};

export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ tab?: string; focus?: string }> }) {
  const user = await requireOnboardedUser();
  const { tab = "review", focus } = await searchParams;
  const statuses = tab === "linked" ? ["confirmed"] : tab === "dismissed" ? ["dismissed"] : ["suggested", "unmatched"];
  const supabase = await createClient();
  const [{ data: emails }, { data: apps }] = await Promise.all([
    supabase
      .from("communication_records")
      .select("id, subject, body, counterpart_name, counterpart_email, classification, classification_reason, match_reason, review_status, application_id, suggested_application_id, origin, occurred_at")
      .eq("user_id", user.id)
      .eq("channel", "email")
      .eq("direction", "inbound")
      .neq("origin", "manual")
      .in("review_status", statuses)
      .order("occurred_at", { ascending: false })
      .limit(100),
    supabase.from("applications").select("id, kind, title, organisation_name, status").eq("user_id", user.id).is("deleted_at", null).order("updated_at", { ascending: false }).limit(300),
  ]);
  const byId = new Map((apps ?? []).map((a) => [a.id as string, a]));
  const label = (a: { title: string; organisation_name: string | null }) => [a.title, a.organisation_name].filter(Boolean).join(" at ");
  const records = (apps ?? []).map((a) => ({ id: a.id as string, label: label(a) }));

  return (
    <>
      <PageHeader
        title="Job emails"
        description="Emails about the jobs and projects you track: ones you forward, and ones from a connected inbox that mention a tracked company, job title or contact. Nothing changes on an application until you say so."
        actions={
          <div className="flex flex-wrap items-start gap-2">
            <CleanUpButton />
            <Link href="/settings/email" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Email settings
            </Link>
          </div>
        }
      />
      <nav aria-label="Email lists" className="mb-4 flex gap-4 text-sm">
        {TABS.map(([key, l]) => (
          <Link key={key} href={`/emails?tab=${key}`} className={tab === key ? "font-medium text-brand-700" : "text-ink-soft hover:text-ink"} aria-current={tab === key ? "page" : undefined}>
            {l}
          </Link>
        ))}
      </nav>
      {(emails ?? []).length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <Inbox className="mx-auto size-8 text-brand-600" aria-hidden />
          <p className="mt-3 font-medium">{tab === "review" ? "Nothing to review" : "Nothing here yet"}</p>
          <p className="mt-1 text-sm text-ink-soft">
            Forward job emails to your private address, or connect your inbox in{" "}
            <Link href="/settings/email" className="underline">
              email settings
            </Link>
            .
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {(emails ?? []).map((e) => {
            const c = (e.classification ?? "general") as Classification;
            const linked = e.application_id ? byId.get(e.application_id as string) : null;
            const suggested = e.suggested_application_id ? byId.get(e.suggested_application_id as string) : null;
            const next = linked ? SUGGESTED_STATUS[c]?.[linked.kind as PipelineKind] : undefined;
            return (
              <li key={e.id} className={cn("space-y-2 rounded-xl border border-line bg-surface p-4", focus === e.id && "ring-2 ring-brand-600")}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={cn("rounded-full px-2 py-0.5 font-medium", TONE[c])}>{CLASSIFICATION_LABELS[c]}</span>
                  <span className="text-ink-faint">
                    {new Date(e.occurred_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {e.origin === "forwarded" ? "forwarded" : `from ${e.origin === "gmail" ? "Gmail" : "Outlook"}`}
                  </span>
                </div>
                <p className="font-medium">{e.subject || "(no subject)"}</p>
                <p className="text-sm text-ink-soft">From {e.counterpart_name ? `${e.counterpart_name} <${e.counterpart_email}>` : e.counterpart_email}</p>
                {e.body ? <p className="line-clamp-3 whitespace-pre-line text-sm text-ink-soft">{(e.body as string).slice(0, 600)}</p> : null}
                {e.classification_reason && c !== "general" ? <p className="text-xs text-ink-faint">Marked as {CLASSIFICATION_LABELS[c].toLowerCase()} because it says &ldquo;{e.classification_reason}&rdquo;.</p> : null}
                {linked ? (
                  <p className="text-sm">
                    Linked to{" "}
                    <Link href={`/${linked.kind === "freelance" ? "freelance" : "applications"}/${linked.id}`} className="text-brand-700 hover:underline">
                      {label(linked)}
                    </Link>{" "}
                    <span className="text-ink-faint">({statusDef(linked.kind as PipelineKind, linked.status as string).label})</span>
                  </p>
                ) : suggested ? (
                  <p className="text-sm">
                    Looks like it&apos;s about <span className="font-medium">{label(suggested)}</span>
                    {e.match_reason ? <span className="text-ink-faint">: {e.match_reason}.</span> : "."}
                  </p>
                ) : (
                  <p className="text-sm text-ink-faint">We couldn&apos;t tell which application this is about.</p>
                )}
                <EmailReview
                  id={e.id as string}
                  suggested={suggested ? { id: suggested.id as string, label: suggested.organisation_name ?? suggested.title } : null}
                  linkedId={(e.application_id as string | null) ?? null}
                  canApplyStatus={Boolean(next && linked && linked.status !== next)}
                  statusLabel={next && linked ? statusDef(linked.kind as PipelineKind, next).label : null}
                  records={records}
                />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
