"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { removeSalaryReport, setQuestionsHidden } from "@/server/admin/actions";

export function HideQuestions({ id, hidden }: { id: string; hidden: boolean }) {
  const [pending, start] = useTransition();
  const [now, setNow] = useState(hidden);
  return (
    <Button
      size="sm"
      variant={now ? "secondary" : "ghost"}
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await setQuestionsHidden(id, !now);
          if (r.ok) setNow(!now);
        })
      }
    >
      {now ? "Show again" : "Hide"}
    </Button>
  );
}

export function RemoveSalary({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [gone, setGone] = useState(false);
  if (gone) return <span className="text-xs font-bold text-ink-soft">Removed</span>;
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      onClick={() =>
        start(async () => {
          if (!confirm("Remove this salary? This can't be undone.")) return;
          const r = await removeSalaryReport(id);
          if (r.ok) setGone(true);
        })
      }
    >
      Remove
    </Button>
  );
}
