"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, LogOut, Plus, ShieldCheck, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { signOut } from "@/app/(auth)/actions";
import { MORE_ITEMS, NAV_ITEMS, TABS, isActive } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** Desktop: the main pages as pills across the top, plus "More". */
export function DesktopTabs({ unread }: { unread: number }) {
  const pathname = usePathname();
  const moreActive = MORE_ITEMS.some((i) => isActive(pathname, [i.href])) && !TABS.some((t) => isActive(pathname, t.match));
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 rounded-full bg-surface p-1.5 shadow-[0_10px_24px_-18px_rgb(47_95_214/0.6)] lg:flex">
      {TABS.map((t) => {
        const active = isActive(pathname, t.match);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-full px-4 py-2 text-sm font-extrabold transition-colors duration-200",
              active ? "bg-night text-white" : "text-ink hover:bg-muted",
            )}
          >
            {t.label}
            {t.href === "/notifications" && unread > 0 ? (
              <span className="absolute right-2 top-1.5 size-2 rounded-full bg-danger-500" aria-label={`${unread} unread`} />
            ) : null}
          </Link>
        );
      })}
      <MoreMenu active={moreActive} />
    </nav>
  );
}

function MoreMenu({ active }: { active: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  // Close after choosing a page.
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  return (
    <details ref={ref} className="group relative">
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-1 rounded-full px-4 py-2 text-sm font-extrabold transition-colors [&::-webkit-details-marker]:hidden",
          active ? "bg-night text-white" : "text-ink hover:bg-muted",
        )}
      >
        More <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="absolute right-0 z-40 mt-3 w-60 animate-pop-in rounded-3xl border border-line bg-surface p-2 shadow-xl">
        {MORE_ITEMS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, [href]) ? "page" : undefined}
            className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-bold hover:bg-muted aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700"
          >
            <Icon className="size-4" aria-hidden /> {label}
          </Link>
        ))}
      </div>
    </details>
  );
}

/** Phones: the floating bottom bar, a + button for adding a job, and the "Me" panel. */
export function PhoneNav({ unread, name, email, planCode, isAdmin }: { unread: number; name: string; email: string; planCode: string; isAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const tabs = TABS.filter((t) => t.href !== "/hiring");
  const showAdd = ["/overview", "/discover", "/applications", "/freelance", "/saved"].some((p) => pathname === p);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const tabClass = (active: boolean) =>
    cn(
      "relative flex min-w-14 flex-1 flex-col items-center gap-0.5 rounded-3xl py-2 text-[11px] font-extrabold transition-colors duration-200",
      active ? "bg-brand-600 text-white" : "text-night-soft",
    );

  return (
    <div className="lg:hidden">
      {showAdd ? (
        <Link
          href="/discover/new"
          aria-label="Add a job you found"
          className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom))] right-5 z-30 flex size-14 animate-pop-in items-center justify-center rounded-full border-4 border-canvas bg-brand-600 text-white shadow-[0_14px_28px_-10px_rgb(47_95_214/0.85)] transition-transform active:scale-90"
        >
          <Plus className="size-6" strokeWidth={2.8} aria-hidden />
        </Link>
      ) : null}

      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex h-[4.5rem] items-center gap-1 rounded-full bg-night px-2 ring-1 ring-white/10 shadow-[0_18px_40px_-18px_rgb(18_25_58/0.8)]"
      >
        {tabs.map((t) => {
          const active = isActive(pathname, t.match);
          return (
            <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={tabClass(active)}>
              <t.icon className="size-5" aria-hidden />
              {t.label}
              {t.href === "/notifications" && unread > 0 ? (
                <span className="absolute right-[calc(50%-1rem)] top-1.5 size-2 rounded-full bg-danger-500" aria-label={`${unread} unread`} />
              ) : null}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-haspopup="dialog" className={tabClass(open)}>
          <UserRound className="size-5" aria-hidden />
          Me
        </button>
      </nav>

      {open
        ? createPortal(
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="All pages">
              <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={() => setOpen(false)} />
              <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] animate-sheet-up overflow-y-auto rounded-t-[2rem] bg-surface px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
                <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line" aria-hidden />
                <div className="mb-4 flex items-center justify-between gap-3 px-1">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-black">{name}</p>
                    <p className="truncate text-sm text-ink-soft">
                      {email}
                      {planCode !== "free" ? (
                        <>
                          {" "}· <span className="capitalize">{planCode}</span> plan
                        </>
                      ) : null}
                    </p>
                  </div>
                  <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted">
                    <X className="size-5" aria-hidden />
                  </button>
                </div>
                <ul className="grid grid-cols-3 gap-2">
                  {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={isActive(pathname, [href]) ? "page" : undefined}
                        className="flex h-full flex-col items-center gap-1.5 rounded-3xl bg-canvas px-2 py-3 text-center text-xs font-extrabold aria-[current=page]:bg-brand-600 aria-[current=page]:text-white"
                      >
                        <Icon className="size-5" aria-hidden />
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-col gap-1">
                  {isAdmin ? (
                    <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-2xl px-3 py-3 text-sm font-bold hover:bg-muted">
                      <ShieldCheck className="size-4" aria-hidden /> Admin
                    </Link>
                  ) : null}
                  <form action={signOut}>
                    <button type="submit" className="flex w-full items-center gap-2 rounded-2xl px-3 py-3 text-sm font-bold text-danger-600 hover:bg-muted">
                      <LogOut className="size-4" aria-hidden /> Sign out
                    </button>
                  </form>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
