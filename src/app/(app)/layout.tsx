import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DesktopTabs, PhoneNav } from "@/components/app/app-nav";
import { NotificationBell } from "@/components/app/notification-bell";
import { UserMenu } from "@/components/app/user-menu";
import { Logo } from "@/components/brand";
import { SetupRequired } from "@/components/setup-required";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { deliverAndCountUnread } from "@/server/reminders/queries";

// Always check the signed-in user per request; never serve a cached shell.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  const user = await requireOnboardedUser();
  // Delivers any due reminders, then counts what's unread (bell and Inbox tab).
  // Also notes that they opened the app (at most once an hour), for Admin's growth numbers.
  const [unread] = await Promise.all([
    deliverAndCountUnread().catch(() => 0),
    createClient()
      .then((db) => db.rpc("touch_last_seen"))
      .catch(() => null),
  ]);
  const name = user.fullName ?? user.email;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex h-[4.5rem] w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo href="/overview" />
          <DesktopTabs unread={unread} />
          <div className="flex items-center gap-2">
            <span className="hidden lg:block">
              <Link href="/discover/new" className={buttonVariants({ size: "md" })}>
                <Plus aria-hidden /> Add a job
              </Link>
            </span>
            <NotificationBell unread={unread} />
            <UserMenu name={name} email={user.email} planCode={user.planCode} isAdmin={user.isAdmin} />
          </div>
        </div>
      </header>
      {/* Room at the bottom on phones for the floating menu bar. */}
      <main className="mx-auto w-full max-w-6xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-2 sm:px-6 lg:pb-12 lg:pt-4">{children}</main>
      <PhoneNav unread={unread} name={name} email={user.email} planCode={user.planCode} isAdmin={user.isAdmin} />
    </div>
  );
}
