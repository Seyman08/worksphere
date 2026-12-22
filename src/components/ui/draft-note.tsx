"use client";

import { History } from "lucide-react";

/** "Picked up where you left off" / "Saved" line shown on forms that save as you type. */
export function DraftNote({ restoredAt, savedAt, onStartOver }: { restoredAt: number | null; savedAt: number | null; onStartOver?: () => void }) {
  if (!restoredAt && !savedAt) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-brand-50 px-3 py-2 text-xs font-bold text-brand-700" role="status">
      <History className="size-3.5 shrink-0" aria-hidden />
      {restoredAt ? "Picked up where you left off." : "Saved as you type."}
      {restoredAt && savedAt ? " Saved as you type." : ""}
      {restoredAt && onStartOver ? (
        <button type="button" onClick={onStartOver} className="underline hover:no-underline">
          Start over
        </button>
      ) : null}
    </p>
  );
}
