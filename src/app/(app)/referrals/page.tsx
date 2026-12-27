import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { AnswerReferral, OfferForm, StopOffering } from "@/components/trust/trust-forms";
import { requireOnboardedUser } from "@/lib/auth/session";
import { relativeDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Referrals" };

type Req = {
  id: string;
  side: "incoming" | "outgoing";
  organisation_name: string;
  job_title: string | null;
  opportunity_id: string | null;
  message: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  other_name: string | null;
  other_headline: string | null;
  other_email: string | null;
};

const STATUS: Record<Req["status"], string> = { pending: "Waiting for an answer", accepted: "Accepted", declined: "Declined" };

/** Give and get referrals: the most effective way to get hired. */
export default async function ReferralsPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const [{ data: reqs }, { data: offers }, { data: exp }] = await Promise.all([
    supabase.rpc("my_referral_requests"),
    supabase.from("referral_offers").select("id, organisation_name, note").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("work_experiences").select("organisation").eq("user_id", user.id),
  ]);
  const all = (reqs ?? []) as Req[];
  const incoming = all.filter((r) => r.side === "incoming");
  const outgoing = all.filter((r) => r.side === "outgoing");
  const offered = new Set((offers ?? []).map((o) => String(o.organisation_name).toLowerCase()));
  const suggestions = [...new Set((exp ?? []).map((e) => String(e.organisation ?? "").trim()).filter((n) => n && !offered.has(n.toLowerCase())))];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Referrals"
        description="A referral is the strongest way into a company. Ask members who work there, and refer others where you work. Contact details are only shared when someone accepts."
      />

      <section className="rounded-3xl bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-black">Requests for you</h2>
        {incoming.length ? (
          <ul className="mt-3 space-y-3">
            {incoming.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line p-4 text-sm">
                <p className="font-black">
                  {r.other_name} · {r.job_title || "a role"} at {r.organisation_name}
                </p>
                {r.other_headline ? <p className="text-ink-soft">{r.other_headline}</p> : null}
                <p className="mt-2 whitespace-pre-line">{r.message}</p>
                <p className="mt-1 text-xs text-ink-soft">{relativeDate(r.created_at)}</p>
                {r.opportunity_id ? (
                  <Link href={`/discover/${r.opportunity_id}`} className="mt-1 inline-block text-sm font-bold text-brand-700 underline underline-offset-2 dark:text-brand-300">
                    See the job
                  </Link>
                ) : null}
                <div className="mt-3">
                  {r.status === "pending" ? (
                    <AnswerReferral id={r.id} />
                  ) : (
                    <p className="font-bold">
                      {STATUS[r.status]}
                      {r.status === "accepted" && r.other_email ? ` · their email: ${r.other_email}` : ""}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-soft">No requests yet. Offer referrals below and members applying there can ask you.</p>
        )}
      </section>

      <section className="rounded-3xl bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-black">Companies you&apos;ll refer for</h2>
        {offers?.length ? (
          <ul className="mt-3 divide-y divide-line text-sm">
            {offers.map((o) => (
              <li key={o.id as string} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <strong>{o.organisation_name as string}</strong>
                  {o.note ? <span className="text-ink-soft"> · {o.note as string}</span> : null}
                </span>
                <StopOffering id={o.id as string} />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <OfferForm suggestions={suggestions} />
        </div>
        <p className="mt-3 text-xs text-ink-soft">People only see how many members can refer at a company, never who, until you accept their request.</p>
      </section>

      <section className="rounded-3xl bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-black">Referrals you asked for</h2>
        {outgoing.length ? (
          <ul className="mt-3 divide-y divide-line text-sm">
            {outgoing.map((r) => (
              <li key={r.id} className="py-3">
                <p className="font-bold">
                  {r.job_title || "A role"} at {r.organisation_name} · {STATUS[r.status]}
                </p>
                {r.status === "accepted" ? (
                  <p className="mt-1">
                    {r.other_name} will refer you. Email them at{" "}
                    <a href={`mailto:${r.other_email}`} className="font-bold text-brand-700 underline dark:text-brand-300">
                      {r.other_email}
                    </a>{" "}
                    with your CV.
                  </p>
                ) : null}
                <p className="text-xs text-ink-soft">{relativeDate(r.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-soft">When a job page says members can refer you, you can ask from there.</p>
        )}
      </section>
    </div>
  );
}
