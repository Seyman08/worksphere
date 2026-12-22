import Link from "next/link";
import { LogOut, Settings, ShieldCheck } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";

function initials(name: string) {
  return (
    name
      .split(/[\s@]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** Uses native <details> so it works without client JS. */
export function UserMenu({ name, email, planCode, isAdmin = false }: { name: string; email: string; planCode: string; isAdmin?: boolean }) {
  return (
    <details className="group relative">
      <summary aria-label="Your account" className="flex cursor-pointer list-none items-center rounded-full transition-transform active:scale-95 [&::-webkit-details-marker]:hidden">
        <span className="flex size-11 items-center justify-center rounded-full bg-sun text-sm font-black text-sun-ink">
          {initials(name)}
        </span>
      </summary>
      <div className="absolute right-0 z-30 mt-3 w-64 animate-pop-in rounded-3xl border border-line bg-surface p-2 shadow-xl">
        <div className="px-3 py-2">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-ink-faint">{email}</p>
          {planCode !== "free" ? <p className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs capitalize text-ink-soft">{planCode} plan</p> : null}
        </div>
        <div className="my-1 h-px bg-line" />
        <Link href="/settings" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted">
          <Settings className="size-4" aria-hidden /> Settings
        </Link>
        {isAdmin ? (
          <Link href="/admin" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted">
            <ShieldCheck className="size-4" aria-hidden /> Admin
          </Link>
        ) : null}
        <form action={signOut}>
          <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted">
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </form>
      </div>
    </details>
  );
}
