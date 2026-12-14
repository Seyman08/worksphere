"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { deleteSubmitted } from "../actions";

export function DeleteSubmitted({ opportunityId }: { opportunityId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!confirming)
    return (
      <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        <Trash2 aria-hidden /> Delete this opportunity
      </Button>
    );
  return (
    <div className="space-y-2">
      <p className="text-sm">Delete it permanently? This also removes it from Saved.</p>
      {error ? <p className="text-sm text-danger-600">{error}</p> : null}
      <div className="flex gap-2">
        <Button
          variant="danger"
          size="sm"
          loading={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await deleteSubmitted(opportunityId);
              if (r && !r.ok) setError(r.error);
            })
          }
        >
          Delete
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
          Keep
        </Button>
      </div>
    </div>
  );
}
