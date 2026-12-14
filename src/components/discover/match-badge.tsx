import type { MatchResult } from "@/lib/matching";
import { cn } from "@/lib/utils";

const TONES: Record<MatchResult["band"], string> = {
  strong: "bg-success-50 text-success-900 border-success-200",
  good: "bg-brand-50 text-brand-900 border-brand-200",
  partial: "bg-warning-50 text-warning-900 border-warning-200",
  weak: "bg-muted text-ink-soft border-line",
  unknown: "bg-muted text-ink-faint border-line",
};

export function MatchBadge({ match, className }: { match: MatchResult; className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", TONES[match.band], className)}
      title={match.summary}
    >
      {match.score === null ? "Match: not enough info" : `${match.score}% match`}
    </span>
  );
}
