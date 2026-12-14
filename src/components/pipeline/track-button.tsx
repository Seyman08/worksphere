"use client";

import { BriefcaseBusiness, Wrench } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { PipelineKind } from "@/lib/pipeline";
import { startFromOpportunity } from "@/server/pipeline-actions";

/** Starts (or opens, if it exists) an application/project for an opportunity. */
export function TrackButton({
  kind,
  opportunityId,
  savedId,
  size = "md",
  variant = "secondary",
}: {
  kind: PipelineKind;
  opportunityId: string;
  savedId?: string | null;
  size?: "sm" | "md";
  variant?: "primary" | "secondary";
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const Icon = kind === "employment" ? BriefcaseBusiness : Wrench;
  return (
    <span className="inline-flex flex-col">
      <Button
        size={size}
        variant={variant}
        loading={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await startFromOpportunity(kind, opportunityId, savedId);
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        <Icon aria-hidden /> {kind === "employment" ? "Track as application" : "Track as project"}
      </Button>
      {error ? (
        <span role="alert" className="mt-1 text-xs text-danger-600">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export const FREELANCE_CATEGORIES = ["freelance", "gig", "consulting"];
export const kindForCategory = (category: string): PipelineKind => (FREELANCE_CATEGORIES.includes(category) ? "freelance" : "employment");
