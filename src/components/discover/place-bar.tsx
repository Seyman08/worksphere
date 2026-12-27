"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { COUNTRIES } from "@/lib/countries";
import { cn } from "@/lib/utils";

const WORK = [
  { value: "", label: "Any" },
  { value: "remote", label: "Remote" },
  { value: "on_site", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
] as const;

/**
 * Where and how: "All countries" by default (a fair mix of the world), any
 * country from one list, with the visitor's own country first so it's one tap
 * away, plus Remote / On-site / Hybrid. Works together with the search words.
 */
export function PlaceBar({
  path,
  query,
  country,
  work,
  nearCountry,
}: {
  /** The page to reload, e.g. "/jobs" or "/discover". */
  path: string;
  /** The rest of the current search (q, filters), kept when this changes. */
  query: Record<string, string | string[]>;
  country: string | null;
  work: string | null;
  /** Where the visitor seems to be (a hint only, never applied for them). */
  nearCountry: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const near = nearCountry ? COUNTRIES.find((c) => c.code === nearCountry) : undefined;

  const go = (next: { country?: string | null; work?: string | null }) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (["country", "work", "where", "region", "page"].includes(k)) continue;
      for (const one of Array.isArray(v) ? v : [v]) if (one) p.append(k, one);
    }
    const c = next.country !== undefined ? next.country : country;
    const w = next.work !== undefined ? next.work : work;
    if (c) p.set("country", c);
    if (w) p.set("work", w);
    const s = p.toString();
    start(() => router.push(s ? `${path}?${s}` : path));
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-2 transition-opacity", pending && "opacity-60")}>
      <label htmlFor="place-country" className="sr-only">
        Country
      </label>
      <select
        id="place-country"
        value={country ?? ""}
        onChange={(e) => go({ country: e.target.value || null })}
        className={cn(
          "h-10 w-full min-w-0 rounded-full border bg-surface px-4 text-sm font-bold sm:w-64",
          country ? "border-brand-500 text-brand-700 dark:text-brand-300" : "border-line text-ink",
        )}
      >
        <option value="">All countries</option>
        {near ? <option value={near.code}>{near.name} (where you are)</option> : null}
        {COUNTRIES.filter((c) => c.code !== near?.code).map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>

      <div role="group" aria-label="Way of working" className="flex w-full rounded-full border border-line bg-surface p-0.5 sm:w-auto">
        {WORK.map((o) => {
          const on = (work ?? "") === o.value;
          return (
            <button
              key={o.value || "any"}
              type="button"
              aria-pressed={on}
              onClick={() => go({ work: o.value || null })}
              className={cn(
                "flex-1 rounded-full px-3 py-1.5 text-sm font-extrabold sm:flex-none",
                on ? "bg-brand-600 text-white" : "text-ink-soft hover:text-ink",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
