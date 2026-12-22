import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { relativeDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { missingEnv } from "@/server/ingestion/adapters";

export const metadata: Metadata = { title: "Where listings come from" };

const STATUS: Record<string, { label: string; className: string; text: string }> = {
  active: { label: "Live", className: "bg-success-50 text-success-900", text: "Listings are fetched automatically." },
  awaiting_authorisation: {
    label: "Not enabled",
    className: "bg-muted text-ink-soft",
    text: "Built but not switched on yet. An admin can switch it on in Admin → Sources.",
  },
  disabled: { label: "Off", className: "bg-muted text-ink-soft", text: "Switched off." },
  needs_key: {
    label: "Needs an API key",
    className: "bg-warning-50 text-warning-900",
    text: "Ready to go once its free API key is added to the server settings (see the README).",
  },
  failing: { label: "Having problems", className: "bg-warning-50 text-warning-900", text: "Recent fetches failed; listings may be out of date." },
};

export default async function SourcesPage() {
  await requireOnboardedUser();
  const supabase = await createClient();
  const { data: sources } = await supabase
    .from("opportunity_sources")
    .select("key, name, kind, homepage_url, status, last_success_at, consecutive_failures")
    .order("status")
    .order("name");

  return (
    <>
      <Link href="/discover" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Discover
      </Link>
      <PageHeader
        title="Where listings come from"
        description="We only use sources that publish their listings for reuse, and we always link back to the original. We don't scrape sites or get around their rules."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {(sources ?? []).map((s) => {
          const status =
            s.status === "active" && missingEnv(s.key).length
              ? STATUS.needs_key!
              : s.consecutive_failures >= 3
                ? STATUS.failing!
                : (STATUS[s.status] ?? STATUS.disabled!);
          return (
            <Card key={s.key}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>{s.name}</CardTitle>
                  <CardDescription>{status.text}</CardDescription>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
                <span>{s.last_success_at ? `Last updated ${relativeDate(s.last_success_at)?.toLowerCase()}` : s.kind === "user_submitted" ? "Opportunities you add yourself" : "Not fetched yet"}</span>
                {s.homepage_url ? (
                  <a href={s.homepage_url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                    Visit site <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-ink-faint">
        Sites like LinkedIn, Indeed, Upwork and Fiverr don&apos;t allow their listings to be reused by other job sites, so we don&apos;t pull from them.
        Company job boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters) are found automatically from the jobs we see, so more companies appear every day.
        You can still{" "}
        <Link href="/discover/new" className="text-brand-700 hover:underline">
          add an opportunity you found there
        </Link>{" "}
        to track it here.
      </p>
    </>
  );
}
