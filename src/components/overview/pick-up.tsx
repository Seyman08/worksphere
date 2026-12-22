"use client";

import { ArrowRight, Check, Clock, History, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LocalTime } from "@/components/motion/local-time";
import { answerApplied } from "@/server/resume/actions";

export type PickUpData = {
  drafts: { key: string; title: string; path: string; updated_at: string }[];
  asks: { opportunity_id: string; title: string; organisation_name: string | null; clicked_at: string }[];
};

/** Top of Home: carry on with unfinished forms, and confirm jobs you went off to apply for. */
export function PickUp({ data }: { data: PickUpData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<Record<string, { text: string; link?: string }>>({});
  if (!data.drafts.length && !data.asks.length) return null;

  const answer = (id: string, a: "applied" | "later" | "no") =>
    start(async () => {
      const r = await answerApplied(id, a);
      setDone((d) => ({ ...d, [id]: { text: r.message, link: r.ok ? r.link : undefined } }));
      router.refresh();
    });

  return (
    <section aria-labelledby="pick-up" className="rounded-[1.75rem] bg-surface p-5 shadow-[0_20px_40px_-30px_rgb(47_95_214/0.7)] sm:p-6 lg:col-span-12">
      <h2 id="pick-up" className="flex items-center gap-2 text-base font-black sm:text-lg">
        <History className="size-5 text-brand-600" aria-hidden /> Pick up where you left off
      </h2>
      <ul className="mt-3 space-y-2">
        {data.asks.map((a) => (
          <li key={a.opportunity_id} className="rounded-2xl bg-sun p-3 text-sun-ink sm:p-4">
            {done[a.opportunity_id] ? (
              <p className="text-sm font-bold">
                {done[a.opportunity_id]!.text}{" "}
                {done[a.opportunity_id]!.link ? (
                  <Link href={done[a.opportunity_id]!.link!} className="underline">Open it</Link>
                ) : null}
              </p>
            ) : (
              <>
                <p className="text-sm font-black">
                  Did you finish applying for {a.title}
                  {a.organisation_name ? ` at ${a.organisation_name}` : ""}?
                </p>
                <p className="text-xs font-bold opacity-80">
                  You went to apply <LocalTime iso={a.clicked_at} style="short" />
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={pending} onClick={() => answer(a.opportunity_id, "applied")} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#12193a] px-4 text-xs font-black text-white disabled:opacity-60">
                    <Check className="size-3.5" aria-hidden /> Yes, I applied
                  </button>
                  <Link href={`/go/${a.opportunity_id}`} target="_blank" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/70 px-4 text-xs font-black">
                    <ArrowRight className="size-3.5" aria-hidden /> Finish it now
                  </Link>
                  <button type="button" disabled={pending} onClick={() => answer(a.opportunity_id, "later")} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/70 px-4 text-xs font-black disabled:opacity-60">
                    <Clock className="size-3.5" aria-hidden /> Not yet
                  </button>
                  <button type="button" disabled={pending} onClick={() => answer(a.opportunity_id, "no")} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-black opacity-80 disabled:opacity-60" aria-label={`Not applying for ${a.title}`}>
                    <X className="size-3.5" aria-hidden /> Not applying
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
        {data.drafts.map((d) => (
          <li key={d.key}>
            <Link href={d.path} className="flex items-center gap-3 rounded-2xl bg-canvas p-3 transition-transform hover:-translate-y-0.5 sm:p-4">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-black">{d.title}</span>
                <span className="block text-xs font-bold text-ink-soft">
                  Saved <LocalTime iso={d.updated_at} style="short" />
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-600 px-3 py-1.5 text-xs font-black text-white">
                Continue <ArrowRight className="size-3.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
