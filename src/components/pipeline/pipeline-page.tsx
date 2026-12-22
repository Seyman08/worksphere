import Link from "next/link";
import { BriefcaseBusiness, Plus, Wrench } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { KIND_META, isClosed, type PipelineKind } from "@/lib/pipeline";
import { loadRecords } from "@/server/pipeline";
import { Board } from "./board";
import { PipelineCalendar } from "./calendar";
import { RecordsTable } from "./records-table";
import { ViewSwitch, type PipelineView } from "./view-switch";

/** Shared page for the employment and freelance pipelines. */
export async function PipelinePage({ kind, searchParams }: { kind: PipelineKind; searchParams: Promise<{ view?: string; month?: string }> }) {
  const user = await requireOnboardedUser();
  const { view: rawView, month } = await searchParams;
  const view: PipelineView = rawView === "table" || rawView === "calendar" ? rawView : "board";
  const meta = KIND_META[kind];

  let records;
  try {
    records = await loadRecords(user.id, kind);
  } catch (e) {
    console.error(e);
    return (
      <>
        <PageHeader title={meta.title} />
        <Alert tone="error">We couldn&apos;t load your {meta.nounPlural}. Refresh to try again.</Alert>
      </>
    );
  }
  const active = records.filter((r) => !isClosed(kind, r.status)).length;

  return (
    <>
      <PageHeader
        title={meta.title}
        description={
          records.length
            ? `${active} active, ${records.length - active} closed.`
            : kind === "employment"
              ? "Track every job application from preparing to offer."
              : "Track proposals and client conversations from first look to awarded."
        }
        actions={
          <>
          <Link href="/applications/direct" className={buttonVariants({ variant: "ghost" })}>
            Applied on Worksphere
          </Link>
          <Link href={`${meta.base}/new`} className={buttonVariants()}>
            <Plus aria-hidden /> {meta.newLabel}
          </Link>
          </>
        }
      />
      {records.length === 0 ? (
        <EmptyState
          icon={kind === "employment" ? BriefcaseBusiness : Wrench}
          title={`No ${meta.nounPlural} yet`}
          description={
            kind === "employment"
              ? "Start one from a saved opportunity or a job in Discover, or add one you applied to elsewhere."
              : "Start one from a freelance opportunity in Discover, or add a client project you're pitching for."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href={`${meta.base}/new`} className={buttonVariants({ size: "sm" })}>
                {meta.newLabel}
              </Link>
              <Link href="/saved" className={buttonVariants({ size: "sm", variant: "secondary" })}>
                From saved
              </Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          <ViewSwitch base={meta.base} current={view} />
          {view === "board" ? <Board kind={kind} records={records} /> : null}
          {view === "table" ? <RecordsTable kind={kind} records={records} /> : null}
          {view === "calendar" ? <PipelineCalendar kind={kind} records={records} month={month} /> : null}
        </div>
      )}
    </>
  );
}
