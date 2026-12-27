import type { ReactNode } from "react";
import Link from "next/link";
import { requireAdmin } from "@/server/admin/guard";

const LINKS = [
  ["/admin", "Overview"],
  ["/admin/users", "Users"],
  ["/admin/posts", "Job posts"],
  ["/admin/reports", "Reports"],
  ["/admin/shared", "Shared"],
  ["/admin/sources", "Sources"],
  ["/admin/logs", "Logs"],
] as const;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="space-y-6">
      <nav aria-label="Admin" className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1 text-sm">
        <span className="px-3 py-1.5 font-semibold text-danger-600">Admin</span>
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className="rounded-lg px-3 py-1.5 text-ink-soft hover:bg-muted hover:text-ink">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
