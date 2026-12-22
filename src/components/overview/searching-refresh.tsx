"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** While a search runs for them, reloads Home's jobs every 30 seconds for a few minutes. */
export function SearchingRefresh() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n++;
      router.refresh();
      if (n >= 6) clearInterval(id);
    }, 30_000);
    return () => clearInterval(id);
  }, [router]);
  return (
    <p className="flex items-center gap-1.5 text-xs font-extrabold text-brand-700" role="status">
      <Loader2 className="size-3.5 animate-spin" aria-hidden /> Searching now…
    </p>
  );
}
