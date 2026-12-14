"use client";

import { Flag } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { REPORT_REASONS } from "@/lib/validation/discovery";
import { reportOpportunity } from "../actions";

export function ReportForm({ opportunityId }: { opportunityId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  if (result?.ok) return <Alert tone="success">{result.text}</Alert>;
  if (!open)
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Flag aria-hidden /> Report this listing
      </Button>
    );

  return (
    <form
      className="space-y-3 rounded-lg border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await reportOpportunity(opportunityId, { reason, details });
          setResult(r.ok ? { ok: true, text: r.message ?? "Thanks for the report." } : { ok: false, text: r.error });
        });
      }}
    >
      <p className="text-sm font-medium">What&apos;s wrong with this listing?</p>
      {result && !result.ok ? <Alert tone="error">{result.text}</Alert> : null}
      <fieldset className="space-y-1">
        <legend className="sr-only">Reason</legend>
        {Object.entries(REPORT_REASONS).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="size-4 accent-brand-600" />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="block text-sm">
        <span className="font-medium">Details (optional)</span>
        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={2000}
          rows={3}
          className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm"
          placeholder="e.g. They asked me to pay for training before an interview."
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending} disabled={!reason}>
          Send report
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
