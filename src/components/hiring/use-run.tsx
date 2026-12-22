"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";

/** Runs a server action, shows its message, and refreshes the page on success. */
export function useRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<ActionResult<T>>, onOk?: (r: ActionResult<T>) => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      if (r.ok) {
        onOk?.(r);
        router.refresh();
      }
    });
  return { msg, setMsg, pending, run };
}

export function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return (
    <p key={msg.text} role={msg.ok ? "status" : "alert"} className={`animate-pop-in text-sm ${msg.ok ? "text-success-600" : "text-danger-600"}`}>
      {msg.text}
    </p>
  );
}
