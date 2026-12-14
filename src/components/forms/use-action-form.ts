"use client";

import { useState, useTransition } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import type { ActionResult } from "@/lib/action-result";

/**
 * Runs a server action for a react-hook-form form, maps server-side field
 * errors back onto the inputs, and exposes a status message.
 */
export function useActionForm<T extends FieldValues>(form: UseFormReturn<T>) {
  const [status, setStatus] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult<unknown>>, onSuccess?: (r: ActionResult<unknown>) => void) {
    setStatus(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setStatus({ tone: "success", text: result.message ?? "Saved." });
        onSuccess?.(result);
      } else {
        setStatus({ tone: "error", text: result.error });
        for (const [name, messages] of Object.entries(result.fieldErrors ?? {})) {
          if (messages?.[0]) form.setError(name as Path<T>, { message: messages[0] });
        }
      }
    });
  }

  return { status, setStatus, pending, run };
}
