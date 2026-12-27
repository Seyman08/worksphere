import Link from "next/link";
import { BadgeCheck, Globe2, MessageSquareReply, MessagesSquare, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { replyLabel, type Reach, type ReplyStats, type SalaryRow } from "@/lib/trust";
import type { SharedQuestion } from "@/server/trust/load";

const box = "rounded-[1.5rem] border p-5 text-sm";

/** How often members who applied heard back, and how fast. */
export function ReplyScore({ stats, company, showEmpty = false }: { stats: ReplyStats | null; company: string | null; showEmpty?: boolean }) {
  if (!stats) {
    if (!showEmpty) return null;
    return (
      <div className={cn(box, "border-line bg-surface")}>
        <p className="flex items-center gap-2 font-black">
          <MessageSquareReply className="size-4 text-ink-faint" aria-hidden /> Reply score
        </p>
        <p className="mt-1 text-ink-soft">
          Not enough Worksphere members have applied {company ? `to ${company} ` : ""}yet to say how often they reply. Track your application here and you&apos;ll help the next person.
        </p>
      </div>
    );
  }
  const l = replyLabel(stats);
  const tone = l.tone === "good" ? "border-success-200 bg-success-50" : l.tone === "mid" ? "border-line bg-surface" : "border-warning-200 bg-warning-50";
  const icon = l.tone === "good" ? "text-success-600" : l.tone === "mid" ? "text-brand-600" : "text-warning-900";
  return (
    <div className={cn(box, tone)}>
      <p className="flex items-center gap-2 font-black">
        <MessageSquareReply className={cn("size-4", icon)} aria-hidden /> {l.title}
      </p>
      <p className="mt-1">{l.detail}</p>
      <p className="mt-1 text-xs text-ink-soft">From applications members tracked in the last year. Names are never shown.</p>
    </div>
  );
}

/** For remote jobs: do they hire where you live, and how would they pay you. */
export function ReachPanel({ reach }: { reach: Reach | null }) {
  if (!reach) return null;
  const tone = reach.verdict === "yes" ? "border-success-200 bg-success-50" : reach.verdict === "no" ? "border-danger-200 bg-danger-50" : "border-line bg-surface";
  const icon = reach.verdict === "yes" ? "text-success-600" : reach.verdict === "no" ? "text-danger-600" : "text-ink-faint";
  return (
    <div className={cn(box, tone)}>
      <p className="flex items-center gap-2 font-black">
        <Globe2 className={cn("size-4", icon)} aria-hidden /> {reach.title}
      </p>
      {reach.how ? <p className="mt-1">{reach.how}</p> : null}
      {reach.note ? <p className="mt-1 text-ink-soft">{reach.note}</p> : null}
      <p className="mt-1 text-xs text-ink-soft">Read from the listing&apos;s own words.</p>
    </div>
  );
}

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0, notation: amount >= 1e7 ? "compact" : "standard" }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString("en")}`;
  }
}

/** What members in this role say they earn (3+ people), with a way to add yours. */
export function SalaryPanel({ rows, role, city, shareHref = "/salaries" }: { rows: SalaryRow[]; role: string; city: string | null; shareHref?: string }) {
  const best = rows[0];
  return (
    <div className={cn(box, "border-line bg-surface")}>
      <p className="flex items-center gap-2 font-black">
        <Wallet className="size-4 text-brand-600" aria-hidden /> What people earn
      </p>
      {best ? (
        <>
          <p className="mt-1">
            {best.scope === "city" && city ? `In ${city}, ` : ""}
            {best.people} members in similar roles earn <strong>
              {money(best.low, best.currency)} to {money(best.high, best.currency)}
            </strong> a month (typical{" "}
            {money(best.median, best.currency)}).
          </p>
          <p className="mt-1 text-xs text-ink-soft">Shared anonymously by members. Use it to check the offer and to negotiate.</p>
        </>
      ) : (
        <p className="mt-1 text-ink-soft">No pay figures for {role || "this role"} yet. They appear once 3 members have shared theirs.</p>
      )}
      <Link href={shareHref} className="mt-2 inline-block text-sm font-bold text-brand-700 underline underline-offset-2 dark:text-brand-300">
        Share what you earn, anonymously
      </Link>
    </div>
  );
}

const STAGE: Record<string, string> = {
  phone_screen: "Phone screen",
  first_interview: "First interview",
  technical: "Technical",
  final: "Final round",
  assessment: "Assessment",
  other: "Interview",
};

/** Questions members were really asked at this company. */
export function QuestionsPanel({ items, company, practiceHref, limit = 6 }: { items: SharedQuestion[]; company: string; practiceHref?: string; limit?: number }) {
  if (!items.length) return null;
  return (
    <div className={cn(box, "border-line bg-surface")}>
      <p className="flex items-center gap-2 font-black">
        <MessagesSquare className="size-4 text-brand-600" aria-hidden /> Asked in interviews at {company}
      </p>
      <ul className="mt-2 space-y-2">
        {items.slice(0, limit).map((q, i) => (
          <li key={i}>
            <p>&ldquo;{q.question}&rdquo;</p>
            <p className="text-xs text-ink-soft">
              {q.role_title}
              {q.stage ? ` · ${STAGE[q.stage] ?? "Interview"}` : ""} · {q.asked_month}
            </p>
          </li>
        ))}
      </ul>
      {practiceHref ? (
        <Link href={practiceHref} className="mt-3 inline-block text-sm font-bold text-brand-700 underline underline-offset-2 dark:text-brand-300">
          Practise these with the interview coach
        </Link>
      ) : null}
      <p className="mt-2 text-xs text-ink-soft">Shared by members after their interviews. Names are never shown.</p>
    </div>
  );
}

/** The listing came straight from the company's own careers site. */
export function OfficialBadge({ company }: { company: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success-50 px-2.5 py-1 text-xs font-black text-success-600">
      <BadgeCheck className="size-3.5" aria-hidden /> From {company ? `${company}'s` : "the company's"} own careers page
    </span>
  );
}
