"use client";

import { History, Search, Sparkles } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ALL_TITLES, JOB_TITLES } from "@/lib/job-titles";
import { cn } from "@/lib/utils";

type Suggestion = { text: string; kind: "recent" | "yours" | "title" | "related" };

const RECENT_KEY = "ws-recent-searches";
/** Lowercase, and "front-end" / "front end" / "frontend" all the same. */
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, "");
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
const groupOf = new Map(JOB_TITLES.flatMap((g) => g.titles.map((t) => [t, g.titles] as const)));

function readRecent(): string[] {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]).filter((x) => typeof x === "string").slice(0, 6);
  } catch {
    return [];
  }
}
export function rememberSearch(q: string) {
  const v = q.trim();
  if (v.length < 2) return;
  try {
    const list = [v, ...readRecent().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

/** How well a title fits what's typed: start of title, start of a word, anywhere (ignoring spaces), or not at all. */
function fit(title: string, typed: string): number {
  const f = flat(typed);
  if (!f) return 0;
  const ft = flat(title);
  if (ft.startsWith(f)) return 3;
  const tw = words(title);
  const qw = words(typed);
  if (qw.every((w) => tw.some((t) => t.startsWith(w)))) return 2;
  return ft.includes(f) ? 1 : 0;
}

export function suggestionsFor(typed: string, roles: string[], recent: string[]): Suggestion[] {
  const q = typed.trim();
  if (!q) {
    return [
      ...recent.map((text) => ({ text, kind: "recent" as const })),
      ...roles.filter((r) => !recent.some((x) => x.toLowerCase() === r.toLowerCase())).map((text) => ({ text, kind: "yours" as const })),
    ].slice(0, 8);
  }
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  const add = (s: Suggestion) => {
    const k = s.text.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(s);
  };
  for (const r of recent) if (fit(r, q) >= 2) add({ text: r, kind: "recent" });
  for (const r of roles) if (fit(r, q) >= 1) add({ text: r, kind: "yours" });
  const ranked = ALL_TITLES.map((t) => ({ t, f: fit(t, q) }))
    .filter((x) => x.f > 0)
    .sort((a, b) => b.f - a.f || a.t.length - b.t.length);
  for (const { t } of ranked.slice(0, 8)) add({ text: t, kind: "title" });
  // A couple of related roles from the same field ("Software Engineer" for "front end").
  const top = ranked[0]?.t;
  if (top && out.length < 8) {
    for (const t of groupOf.get(top) ?? []) {
      if (out.length >= 8) break;
      if (/engineer|developer|designer|manager|analyst/i.test(t) && fit(t, q) === 0 && out.filter((s) => s.kind === "related").length < 3) add({ text: t, kind: "related" });
    }
  }
  return out.slice(0, 8);
}

/**
 * A search box that suggests job titles as you type (and your recent searches
 * and own roles when empty). Picking one searches straight away. Arrow keys
 * move through the list, Enter picks, Escape closes.
 */
export function SearchSuggest({
  name = "q",
  defaultValue = "",
  placeholder,
  ariaLabel,
  roles = [],
  className,
  inputClassName,
  icon = true,
}: {
  name?: string;
  defaultValue?: string;
  placeholder?: string;
  ariaLabel: string;
  roles?: string[];
  className?: string;
  inputClassName?: string;
  icon?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const listId = useId();
  const items = useMemo(() => (open ? suggestionsFor(value, roles, recent) : []), [open, value, roles, recent]);

  useEffect(() => {
    const t = setTimeout(() => setRecent(readRecent()), 0);
    // Remember what's searched from this box.
    const form = ref.current?.form;
    const onSubmit = () => rememberSearch(ref.current?.value ?? "");
    form?.addEventListener("submit", onSubmit);
    return () => {
      clearTimeout(t);
      form?.removeEventListener("submit", onSubmit);
    };
  }, []);

  const pick = (text: string) => {
    setValue(text);
    setOpen(false);
    if (ref.current) ref.current.value = text;
    rememberSearch(text);
    ref.current?.form?.requestSubmit();
  };

  return (
    <div className={cn("relative", className)}>
      {icon ? <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden /> : null}
      <input
        ref={ref}
        name={name}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className={inputClassName}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(items[active]!.text);
          } else if (e.key === "Escape") {
            setOpen(false);
            setActive(-1);
          }
        }}
      />
      {open && items.length ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-40 max-h-80 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 text-left text-sm text-ink shadow-[0_18px_40px_-18px_rgb(18_25_58/0.45)] animate-pop-in"
        >
          {!value.trim() ? <li className="px-3 pb-1 pt-1.5 text-xs font-extrabold text-ink-faint">{recent.length ? "Recent and your roles" : "Your roles"}</li> : null}
          {items.map((s, i) => (
            <li
              key={`${s.kind}-${s.text}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s.text);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 font-bold", i === active ? "bg-brand-50 text-brand-700" : "hover:bg-muted")}
            >
              {s.kind === "recent" ? (
                <History className="size-4 shrink-0 text-ink-faint" aria-hidden />
              ) : s.kind === "yours" ? (
                <Sparkles className="size-4 shrink-0 text-brand-600" aria-hidden />
              ) : (
                <Search className="size-4 shrink-0 text-ink-faint" aria-hidden />
              )}
              <span className="min-w-0 flex-1 truncate">{s.text}</span>
              {s.kind === "yours" ? <span className="shrink-0 text-xs font-bold text-ink-faint">your role</span> : s.kind === "related" ? <span className="shrink-0 text-xs font-bold text-ink-faint">related</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
