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
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-1 hover:bg-muted [&::-webkit-details-marker]:hidden">
        <span className="flex size-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
          {initials(name)}
        </span>
        <span className="hidden text-sm font-medium sm:inline">{name}</span>
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-line bg-surface p-2 shadow-lg">
        <div className="px-3 py-2">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-ink-faint">{email}</p>
          <p className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs capitalize text-ink-soft">{planCode} plan</p>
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
