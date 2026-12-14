"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { setSaved } from "@/app/(app)/discover/actions";
import { cn } from "@/lib/utils";

export function SaveButton({ opportunityId, initialSaved, withLabel = false }: { opportunityId: string; initialSaved: boolean; withLabel?: boolean }) {
  const [saved, setSavedState] = useState(initialSaved);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !saved;
    setSavedState(next); // optimistic
    setError(null);
    startTransition(async () => {
      const r = await setSaved(opportunityId, next);
      if (!r.ok) {
        setSavedState(!next);
        setError(r.error);
      }
    });
  }

  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={saved}
        aria-label={saved ? "Remove from saved" : "Save opportunity"}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors disabled:opacity-60",
          saved ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-soft hover:bg-muted",
        )}
      >
        <Icon className="size-4" aria-hidden />
        {withLabel ? (saved ? "Saved" : "Save") : null}
      </button>
      {error ? (
        <span role="alert" className="mt-1 max-w-56 text-right text-xs text-danger-600">
          {error}
        </span>
      ) : null}
    </span>
  );
}
