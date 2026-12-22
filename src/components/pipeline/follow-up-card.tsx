"use client";

import { Check, Copy, Mail } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** A ready-to-send follow-up message: copy it, or open it in your email app. */
export function FollowUpCard({ subject, body, email }: { subject: string; body: string; email: string | null }) {
  const [text, setText] = useState(body);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm font-bold">Subject: {subject}</p>
      <textarea
        aria-label="Follow-up message"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={9}
        className="w-full rounded-2xl border border-line bg-surface p-3 text-sm leading-relaxed"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`Subject: ${subject}\n\n${text}`);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* they can select and copy it */
            }
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy message"}
        </Button>
        {email ? (
          <a href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`} className="inline-flex h-10 items-center gap-2 rounded-full bg-brand-600 px-4 text-sm font-extrabold text-white sm:h-11">
            <Mail className="size-4" aria-hidden /> Email {email}
          </a>
        ) : null}
      </div>
      <p className="text-xs text-ink-soft">Edit it as you like. When you send it, add it under Messages so it&apos;s on record.</p>
    </div>
  );
}
