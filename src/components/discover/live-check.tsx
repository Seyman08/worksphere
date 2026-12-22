"use client";

import { CircleCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Checks, as the page opens, that the job is still open on the employer's
 * site. If it has closed, the page reloads to show that instead of Apply.
 */
export function LiveCheck({ opportunityId, checkedAt, result }: { opportunityId: string; checkedAt: string | null; result: string | null }) {
  const router = useRouter();
  // Worked out once, when the page opens.
  const [recent] = useState(() => Boolean(checkedAt && Date.now() - new Date(checkedAt).getTime() < 12 * 3_600_000 && result !== "unknown"));
  const [state, setState] = useState<"checking" | "open" | "unknown" | "idle">(recent ? (result === "open" ? "open" : "idle") : "checking");

  useEffect(() => {
    if (recent) return;
    let cancelled = false;
    fetch(`/api/opportunities/${opportunityId}/check`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { result?: string } | null) => {
        if (cancelled) return;
        if (d?.result === "closed") router.refresh();
        else setState(d?.result === "open" ? "open" : "unknown");
      })
      .catch(() => !cancelled && setState("unknown"));
    return () => {
      cancelled = true;
    };
  }, [opportunityId, recent, router]);

  if (state === "checking")
    return (
      <p className="flex items-center gap-1.5 text-xs text-ink-soft" role="status">
        <Loader2 className="size-3.5 animate-spin" aria-hidden /> Checking it&apos;s still open…
      </p>
    );
  if (state === "open")
    return (
      <p className="flex items-center gap-1.5 text-xs text-success-600" role="status">
        <CircleCheck className="size-3.5" aria-hidden /> Checked: still open on the employer&apos;s site
      </p>
    );
  if (state === "unknown")
    return <p className="text-xs text-ink-soft" role="status">We couldn&apos;t confirm it&apos;s still open. The employer&apos;s site may say if it has closed.</p>;
  return null;
}
