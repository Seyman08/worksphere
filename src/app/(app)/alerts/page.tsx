import type { Metadata } from "next";
import Link from "next/link";
import { BellRing } from "lucide-react";
import { AlertRow } from "@/components/alerts/alert-controls";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { describeSearch, paramsFromQuery, toQueryString } from "@/lib/discovery-params";
import { alertKeywords } from "@/server/alerts/logic";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import type { AlertFrequency } from "@/lib/validation/alerts";
import { emailConfigured } from "@/server/reminders/email";
import { telegramConfigured } from "@/server/telegram/send";

export const metadata: Metadata = { title: "Job alerts" };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "not yet");

export default async function AlertsPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const [{ data }, entitlements, { data: tg }] = await Promise.all([
    supabase.from("saved_searches").select("id, name, query, frequency, email_enabled, last_checked_at, last_notified_at, last_match_count").eq("user_id", user.id).order("created_at", { ascending: false }),
    getEntitlements(supabase, user.id),
    supabase.from("telegram_links").select("enabled, username").eq("user_id", user.id).maybeSingle(),
  ]);
  const alerts = data ?? [];
  // Telegram has no switch per alert: once it's connected, every alert goes there too.
  const telegramOn = telegramConfigured() && entitlements.features.telegram === true;
  const telegramNote = !telegramOn
    ? null
    : tg?.enabled
      ? { tone: "success" as const, text: `Every alert also goes to your Telegram${tg.username ? ` (@${tg.username})` : ""}, the moment it's sent.`, link: "Telegram settings" }
      : tg
        ? { tone: "info" as const, text: "Your Telegram is connected but paused, so alerts aren't going there.", link: "Turn Telegram back on" }
        : { tone: "info" as const, text: "Get every alert in Telegram too: connect it once and all your alerts go there.", link: "Connect Telegram" };
  const limit = entitlements.limits.job_alerts ?? 0;

  return (
    <>
      <PageHeader
        title="Job alerts"
        description={`Saved searches that tell you when new listings match. ${alerts.length} of ${limit} used on your plan.`}
        actions={
          <Link href="/discover" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            New alert from a search
          </Link>
        }
      />
      {telegramNote ? (
        <Alert tone={telegramNote.tone} className="mb-4">
          {telegramNote.text}{" "}
          <Link href="/settings#telegram" className="font-bold underline underline-offset-2">
            {telegramNote.link}
          </Link>
        </Alert>
      ) : null}
      {!emailConfigured() ? <Alert tone="info" className="mb-4">Email alerts aren&apos;t switched on for this site yet, so alerts appear under the bell only.</Alert> : null}
      {alerts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <BellRing className="mx-auto size-8 text-brand-600" aria-hidden />
          <p className="mt-3 font-medium">No alerts yet</p>
          <p className="mt-1 text-sm text-ink-soft">
            Search on <Link href="/discover" className="underline">Discover</Link>, set your filters, then click <strong>Get alerts</strong>.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {alerts.map((a) => {
            const saved = paramsFromQuery(a.query);
            const keywords = alertKeywords(a.name, saved.q, describeSearch(saved));
            const params = keywords ? { ...saved, q: keywords } : saved;
            return (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <Link href={`/discover${toQueryString(params, { sort: "discovered" })}`} className="font-medium text-brand-700 hover:underline">
                    {a.name}
                  </Link>
                  <p className="text-sm text-ink-soft">
                    {keywords ? `Jobs with “${keywords}” in the title` : "Every new listing"}
                    {describeSearch({ ...params, q: "" }) !== "All listings" ? ` · ${describeSearch({ ...params, q: "" })}` : ""}
                  </p>
                  <p className="text-xs text-ink-faint">
                    Last checked {fmt(a.last_checked_at)}
                    {a.last_notified_at ? ` · last alert ${fmt(a.last_notified_at)}` : ""}
                  </p>
                </div>
                <AlertRow id={a.id} frequency={a.frequency as AlertFrequency} email={a.email_enabled} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-faint">New listings are fetched once a day, and alerts are checked straight after. Only jobs with your alert&apos;s words in the title count, and on a day with none you&apos;ll get a short note saying so. You won&apos;t be told twice about the same listing, or about ones you&apos;ve already saved or tracked.</p>
    </>
  );
}
