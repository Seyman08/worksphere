"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

export function GoogleButton({
  action,
  onError,
}: {
  action: () => Promise<ActionResult>;
  onError: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="secondary"
      className="w-full"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await action();
          if (result && !result.ok) onError(result.error);
        })
      }
    >
      Continue with Google
    </Button>
  );
}
