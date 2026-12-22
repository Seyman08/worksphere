"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { setTelegramEnabled, startTelegramLink, unlinkTelegram } from "@/server/telegram/actions";

export function TelegramCard({ available, linked, enabled, username }: { available: boolean; linked: boolean; enabled: boolean; username: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg({ tone: r.ok ? "success" : "error", text: r.message ?? (r.ok ? "Done." : "Something went wrong.") });
      router.refresh();
    });

  if (!available) return <p className="text-sm text-ink-soft">Telegram alerts aren&apos;t switched on for this site yet.</p>;
  return (
    <div className="space-y-3">
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      {linked ? (
        <>
          <p className="text-sm">
            Connected{username ? ` to @${username}` : ""}. {enabled ? "Alerts are on." : "Alerts are paused."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={pending} onClick={() => run(() => setTelegramEnabled(!enabled))}>
              {enabled ? "Pause Telegram alerts" : "Turn Telegram alerts on"}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => run(unlinkTelegram)}>
              Disconnect
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-soft">Get new matching jobs, follow-up reminders and jobs from companies you follow in Telegram. Press the button, then press Start in Telegram.</p>
          <Button
            loading={pending}
            onClick={() =>
              start(async () => {
                // Open the window first so phones don't block it.
                const w = window.open("", "_blank");
                const r = await startTelegramLink();
                if (!r.ok || !r.data) {
                  w?.close();
                  return setMsg({ tone: "error", text: r.ok ? "Something went wrong." : r.message });
                }
                if (w) w.location.href = r.data.url;
                else window.location.href = r.data.url;
                setMsg({ tone: "info", text: "Press Start in Telegram, then come back and refresh this page." });
              })
            }
          >
            <Send aria-hidden /> Connect Telegram
          </Button>
        </>
      )}
    </div>
  );
}
