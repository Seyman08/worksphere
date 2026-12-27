"use client";

import { useActionState, useState, useTransition } from "react";
import { Handshake, MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { COUNTRIES } from "@/lib/countries";
import type { ActionResult } from "@/lib/action-result";
import { answerReferral, deleteSalary, offerReferrals, requestReferral, shareInterviewQuestions, shareSalary, stopOffering } from "@/server/trust/actions";

const input = "mt-1 h-11 w-full rounded-xl border border-line bg-canvas px-3 text-sm focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200";
const label = "block text-sm font-bold";

function Result({ r }: { r: ActionResult<unknown> | null }) {
  if (!r) return null;
  return <Alert tone={r.ok ? "success" : "error"}>{r.ok ? (r.message ?? "Done.") : r.error}</Alert>;
}

const CURRENCIES = ["NGN", "GBP", "USD", "EUR", "GHS", "KES", "ZAR", "CAD"];

/** Share what you earn, anonymously. */
export function SalaryForm({ defaults }: { defaults: { country: string; currency: string; city?: string | null; role?: string | null } }) {
  const [r, action, pending] = useActionState(shareSalary, null);
  return (
    <form action={action} className="space-y-4">
      <Result r={r} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Your job title
          <input name="role_title" required maxLength={120} defaultValue={defaults.role ?? ""} placeholder="e.g. Product Manager" className={input} />
        </label>
        <label className={label}>
          Company (optional, never shown)
          <input name="organisation_name" maxLength={160} placeholder="e.g. Moniepoint" className={input} />
        </label>
        <label className={label}>
          City
          <input name="city" maxLength={80} defaultValue={defaults.city ?? ""} placeholder="e.g. Lagos" className={input} />
        </label>
        <label className={label}>
          Country
          <select name="country" defaultValue={defaults.country} className={input}>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-[7rem_1fr_7rem] gap-2 sm:col-span-2">
          <label className={label}>
            Currency
            <select name="currency" defaultValue={defaults.currency} className={input}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            Pay before tax
            <input name="amount" required inputMode="decimal" type="number" min="1" step="any" placeholder="e.g. 850000" className={input} />
          </label>
          <label className={label}>
            Per
            <select name="period" defaultValue="month" className={input}>
              <option value="month">Month</option>
              <option value="year">Year</option>
            </select>
          </label>
        </div>
        <label className={label}>
          Years of experience
          <input name="years_experience" type="number" min="0" max="60" placeholder="e.g. 3" className={input} />
        </label>
        <label className={label}>
          Type of work
          <select name="employment_type" defaultValue="full_time" className={input}>
            <option value="full_time">Full-time</option>
            <option value="part_time">Part-time</option>
            <option value="contract">Contract</option>
            <option value="internship">Internship</option>
            <option value="freelance">Freelance</option>
          </select>
        </label>
      </div>
      <Button type="submit" loading={pending}>
        Share anonymously
      </Button>
      <p className="text-xs text-ink-soft">Nobody can see your figure or your name. It only counts in ranges once 3 or more people in the same role have shared.</p>
    </form>
  );
}

export function DeleteSalary({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" loading={pending} onClick={() => start(async () => void (await deleteSalary(id)))}>
      Remove
    </Button>
  );
}

/** Share the questions you were asked. */
export function QuestionsForm({ company, role, applicationId, compact }: { company: string; role: string; applicationId?: string; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const [r, action, pending] = useActionState(shareInterviewQuestions, null);
  if (r?.ok) return <Alert tone="success">{r.message}</Alert>;
  if (!open)
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <MessagesSquare aria-hidden /> Share the questions you were asked
      </Button>
    );
  return (
    <form action={action} className="space-y-3">
      <Result r={r} />
      <input type="hidden" name="organisation_name" value={company} />
      <input type="hidden" name="application_id" value={applicationId ?? ""} />
      <label className={label}>
        Role
        <input name="role_title" defaultValue={role} required maxLength={160} className={input} />
      </label>
      <label className={label}>
        Stage
        <select name="stage" defaultValue="first_interview" className={input}>
          <option value="phone_screen">Phone screen</option>
          <option value="first_interview">First interview</option>
          <option value="technical">Technical</option>
          <option value="assessment">Assessment</option>
          <option value="final">Final round</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label className={label}>
        Questions, one per line
        <textarea
          name="questions"
          required
          rows={5}
          maxLength={4000}
          placeholder={"Tell me about yourself.\nWhy do you want to work at " + company + "?\nDescribe a campaign you're proud of."}
          className="mt-1 w-full rounded-xl border border-line bg-canvas p-3 text-sm"
        />
      </label>
      <Button type="submit" size="sm" loading={pending}>
        Share questions
      </Button>
      <p className="text-xs text-ink-soft">Shared without your name. Don&apos;t include anything private, like interviewers&apos; names or contacts.</p>
    </form>
  );
}

/** Ask members at a company for a referral. */
export function ReferralAsk({ company, count, jobTitle, opportunityId, myName }: { company: string; count: number; jobTitle: string; opportunityId?: string; myName: string }) {
  const [open, setOpen] = useState(false);
  const [r, action, pending] = useActionState(requestReferral, null);
  if (!count) return null;
  return (
    <div className="rounded-[1.5rem] border border-brand-200 bg-brand-50 p-5 text-sm dark:bg-brand-900/30">
      <p className="flex items-center gap-2 font-black">
        <Handshake className="size-4 text-brand-600" aria-hidden />
        {count === 1 ? "A Worksphere member can refer you" : `${count} Worksphere members can refer you`} at {company}
      </p>
      <p className="mt-1 text-ink-soft">Referred candidates are far more likely to be hired. Ask, and they&apos;ll see your name, headline and message.</p>
      {r?.ok ? (
        <Alert tone="success" className="mt-3">
          {r.message}
        </Alert>
      ) : open ? (
        <form action={action} className="mt-3 space-y-3">
          <Result r={r} />
          <input type="hidden" name="organisation_name" value={company} />
          <input type="hidden" name="opportunity_id" value={opportunityId ?? ""} />
          <input type="hidden" name="job_title" value={jobTitle} />
          <textarea
            name="message"
            required
            rows={5}
            maxLength={1200}
            defaultValue={`Hi! I'm ${myName || "a Worksphere member"} and I'm applying for the ${jobTitle} role at ${company}. I'd be really grateful for a referral. Happy to send my CV and tell you more about my experience. Thank you!`}
            className="w-full rounded-xl border border-line bg-canvas p-3 text-sm"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={pending}>
              Send request
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button className="mt-3" size="sm" onClick={() => setOpen(true)}>
          Ask for a referral
        </Button>
      )}
    </div>
  );
}

/** Offer referrals at a company you work or worked at. */
export function OfferForm({ suggestions }: { suggestions: string[] }) {
  const [r, action, pending] = useActionState(offerReferrals, null);
  return (
    <form action={action} className="space-y-3">
      <Result r={r} />
      <label className={label}>
        Company
        <input name="organisation_name" required maxLength={160} list="offer-companies" placeholder="Where you work or worked" className={input} />
        <datalist id="offer-companies">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      <label className={label}>
        Note for people asking (optional)
        <input name="note" maxLength={300} placeholder="e.g. Engineering roles only" className={input} />
      </label>
      <Button type="submit" loading={pending}>
        <Handshake aria-hidden /> Offer referrals here
      </Button>
    </form>
  );
}

export function StopOffering({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" loading={pending} onClick={() => start(async () => void (await stopOffering(id)))}>
      Stop
    </Button>
  );
}

export function AnswerReferral({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  if (msg) return <p className="text-sm font-bold text-success-600">{msg}</p>;
  const go = (accept: boolean) =>
    start(async () => {
      const r = await answerReferral(id, accept);
      setMsg(r.ok ? (r.message ?? "Done.") : r.error);
    });
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" loading={pending} onClick={() => go(true)}>
        Accept and share my email
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => go(false)}>
        Decline
      </Button>
    </div>
  );
}
