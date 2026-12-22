"use client";

import { Check, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Shares a public page: the phone's share sheet where there is one, otherwise copies the link. */
export function ShareButton({ path, title, size = "lg" }: { path: string; title: string; size?: "sm" | "md" | "lg" }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size={size}
      onClick={async () => {
        const url = `${window.location.origin}${path}`;
        if (navigator.share) {
          await navigator.share({ title, url }).catch(() => {});
          return;
        }
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Copy this link", url);
        }
      }}
    >
      {copied ? <Check aria-hidden /> : <Share2 aria-hidden />} {copied ? "Link copied" : "Share"}
    </Button>
  );
}
