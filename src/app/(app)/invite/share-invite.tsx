"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const MESSAGE = "I'm using Worksphere to find jobs and freelance work. It shows your best matches every day. Join with my link:";

export function ShareInvite({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const text = `${MESSAGE} ${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the link is shown, so they can copy it by hand */
    }
  };
  return (
    <div className="space-y-3">
      <p className="break-all rounded-2xl bg-canvas px-4 py-3 font-mono text-sm">{link}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={copy} variant="secondary">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy link"}
        </Button>
        <a className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-extrabold text-white sm:h-11" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">
          WhatsApp
        </a>
        <a className="inline-flex h-10 items-center gap-2 rounded-full bg-[#229ED9] px-4 text-sm font-extrabold text-white sm:h-11" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(MESSAGE)}`} target="_blank" rel="noopener">
          Telegram
        </a>
        <Button
          variant="ghost"
          onClick={() => {
            if (navigator.share) navigator.share({ title: "Join me on Worksphere", text: MESSAGE, url: link }).catch(() => {});
            else copy();
          }}
        >
          <Share2 aria-hidden /> More
        </Button>
      </div>
    </div>
  );
}
