"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { sendMessage } from "@/server/hiring/actions";
import { Msg, useRun } from "./use-run";

export type ThreadMessage = { id: string; mine: boolean; author: string; body: string; at: string };

export function MessageThread({ appId, messages, placeholder }: { appId: string; messages: ThreadMessage[]; placeholder: string }) {
  const [body, setBody] = useState("");
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-4">
      {messages.length ? (
        <ol className="space-y-3" aria-label="Messages">
          {messages.map((m) => (
            <li key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${m.mine ? "bg-brand-600 text-white" : "bg-muted text-ink"}`}>
                <p className={`text-xs ${m.mine ? "text-white/80" : "text-ink-soft"}`}>
                  {m.author} · {new Date(m.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-ink-soft">No messages yet.</p>
      )}
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => sendMessage(appId, body), () => setBody("")); }}>
        <textarea aria-label="Write a message" rows={3} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={placeholder} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
        <div className="flex items-center gap-3">
          <Button type="submit" size="sm" loading={pending} disabled={!body.trim()}>Send</Button>
          <Msg msg={msg} />
        </div>
      </form>
    </div>
  );
}
