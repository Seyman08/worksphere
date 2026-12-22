"use client";

import { CircleCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { relativeDate } from "@/lib/format";

/**
 * Shows the proof that a job is open, and re-checks the employer's page as
 * the job opens if the last check is over 12 hours old. If it has closed, the
 * page reloads to say so instead of showing Apply.
 */
export function LiveCheck({
  opportunityId,
  checkedAt,
  result,
  liveBoard,
  boardSeenAt,
  listedOn,
}: {
  opportunityId: string;
  checkedAt: string | null;
  result: string | null;
  liveBoard: boolean;
  boardSeenAt: string | null;
  /** Name of the feed it's listed on, when that isn't the employer's own board. */
  listedOn?: string;
}) {
  const router = useRouter();
  const lastOpenAt = result === "open" ? checkedAt : null;
  const [recent] = useState(() => liveBoard || Boolean(lastOpenAt && Date.now() - new Date(lastOpenAt).getTime() < 12 * 3_600_000));
  const [state, setState] = useState<{ kind: "checking" | "open" | "stale"; at: string | null; now?: boolean }>(
    recent ? { kind: "open", at: liveBoard ? boardSeenAt : lastOpenAt } : { kind: "checking", at: null },
  );

  useEffect(() => {
    if (recent) return;
    let cancelled = false;
    fetch(`/api/opportunities/${opportunityId}/check`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { result?: string } | null) => {
        if (cancelled) return;
        if (d?.result === "closed") router.refresh();
        else if (d?.result === "open") setState({ kind: "open", at: null, now: true });
        else setState({ kind: "stale", at: lastOpenAt });
      })
      .catch(() => !cancelled && setState({ kind: "stale", at: lastOpenAt }));
    return () => {
      cancelled = true;
    };
  }, [opportunityId, recent, router, lastOpenAt]);

  if (state.kind === "checking")
    return (
      <p className="flex items-center gap-1.5 text-xs font-bold text-ink-soft" role="status">
        <Loader2 className="size-3.5 animate-spin" aria-hidden /> Checking it&apos;s still open…
      </p>
    );
  if (state.kind === "open")
    return (
      <p className="flex items-center gap-1.5 text-xs font-extrabold text-success-600" role="status">
        <CircleCheck className="size-3.5 shrink-0" aria-hidden />
        {liveBoard
          ? `${listedOn ? `Listed on ${listedOn}` : "On the employer's live jobs board"}${state.at ? ` (seen ${relativeDate(state.at)?.toLowerCase()})` : ""}`
          : `Checked ${state.now ? "just now" : relativeDate(state.at)?.toLowerCase() ?? "recently"}: still open on the employer's site`}
      </p>
    );
  // The employer's site didn't answer this time.
  return state.at ? (
    <p className="flex items-center gap-1.5 text-xs font-extrabold text-success-600" role="status">
      <CircleCheck className="size-3.5 shrink-0" aria-hidden /> Confirmed open {relativeDate(state.at)?.toLowerCase()} on the employer&apos;s site
    </p>
  ) : (
    <p className="text-xs font-bold text-ink-soft" role="status">
      Open the employer&apos;s page to check it&apos;s still taking applications.
    </p>
  );
}
