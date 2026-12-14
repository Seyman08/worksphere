import Link from "next/link";
import { AlertTriangle, CircleCheck, Info, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RiskAssessment } from "@/lib/risk";
import { cn } from "@/lib/utils";

const HEAD = {
  potential_risk: { icon: ShieldAlert, className: "text-danger-600", box: "border-danger-200 bg-danger-50" },
  strong_legitimacy: { icon: ShieldCheck, className: "text-success-600", box: "border-success-200 bg-success-50" },
  information_available: { icon: ShieldCheck, className: "text-brand-700", box: "border-line bg-surface" },
  verification_incomplete: { icon: ShieldQuestion, className: "text-ink-soft", box: "border-line bg-surface" },
} as const;

export function ListingChecks({ assessment }: { assessment: RiskAssessment }) {
  const head = HEAD[assessment.status];
  const Icon = head.icon;
  return (
    <Card className={cn(head.box)}>
      <CardHeader>
        <CardTitle className={cn("flex items-center gap-2", head.className)}>
          <Icon className="size-5" aria-hidden /> {assessment.label}
        </CardTitle>
        <CardDescription>{assessment.summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {assessment.signals.length ? (
          <ul className="space-y-2.5 text-sm">
            {assessment.signals.map((s, i) => {
              const SIcon = s.tone === "warning" ? AlertTriangle : s.tone === "positive" ? CircleCheck : Info;
              return (
                <li key={i} className="flex gap-2">
                  <SIcon
                    className={cn("mt-0.5 size-4 shrink-0", s.tone === "warning" ? (s.severity === "high" ? "text-danger-600" : "text-warning-900") : s.tone === "positive" ? "text-success-600" : "text-ink-faint")}
                    aria-label={s.tone === "warning" ? "Warning" : s.tone === "positive" ? "Good sign" : "Note"}
                  />
                  <div>
                    <p>{s.text}</p>
                    {s.evidence ? <p className="mt-0.5 rounded bg-muted px-2 py-1 text-xs italic text-ink-soft">&ldquo;{s.evidence}&rdquo;</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className="text-xs text-ink-faint">
          Automatic checks of the listing&apos;s wording and source. They can miss things and can&apos;t confirm an employer is real. Never pay to apply, and don&apos;t share bank
          or ID details before you&apos;ve checked the employer.
        </p>
      </CardContent>
    </Card>
  );
}

export type EmployerFacts = {
  name: string;
  website: string | null;
  activeListings: number;
  sources: string[];
  firstSeen: string | null;
  yourRecords: { id: string; kind: "employment" | "freelance"; title: string; status: string }[];
};

export function EmployerPanel({ facts, statusLabel }: { facts: EmployerFacts; statusLabel: (kind: "employment" | "freelance", status: string) => string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>About {facts.name}</CardTitle>
        <CardDescription>What we know from listings in this app and your own records.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="space-y-2">
          <div className="grid grid-cols-[120px_1fr] gap-2">
            <dt className="text-ink-faint">Open listings here</dt>
            <dd>{facts.activeListings}</dd>
          </div>
          {facts.sources.length ? (
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="text-ink-faint">Listed on</dt>
              <dd>{facts.sources.join(", ")}</dd>
            </div>
          ) : null}
          {facts.firstSeen ? (
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="text-ink-faint">First seen</dt>
              <dd>{new Date(facts.firstSeen).toLocaleDateString("en-GB", { dateStyle: "medium" })}</dd>
            </div>
          ) : null}
          {facts.website ? (
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="text-ink-faint">Website</dt>
              <dd className="break-all">{facts.website}</dd>
            </div>
          ) : null}
        </dl>
        {facts.activeListings > 1 ? (
          <Link href={`/discover?q=${encodeURIComponent(`"${facts.name}"`)}`} className="text-brand-700 hover:underline">
            See their other listings
          </Link>
        ) : null}
        <div className="border-t border-line pt-3">
          <p className="font-medium">Your history with them</p>
          {facts.yourRecords.length ? (
            <ul className="mt-1 space-y-1">
              {facts.yourRecords.map((r) => (
                <li key={r.id}>
                  <Link href={`/${r.kind === "freelance" ? "freelance" : "applications"}/${r.id}`} className="text-brand-700 hover:underline">
                    {r.title}
                  </Link>{" "}
                  <span className="text-ink-faint">· {statusLabel(r.kind, r.status)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-faint">You haven&apos;t tracked anything with them yet.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
