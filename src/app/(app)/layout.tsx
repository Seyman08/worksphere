import type { ReactNode } from "react";
import { NotificationBell } from "@/components/app/notification-bell";
import { AppSidebar, MobileNav } from "@/components/app/sidebar";
import { UserMenu } from "@/components/app/user-menu";
import { SetupRequired } from "@/components/setup-required";
import { requireOnboardedUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";

// Always check the signed-in user per request; never serve a cached shell.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  const user = await requireOnboardedUser();

  return (
    <div className="flex min-h-dvh">
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
          <MobileNav />
          <div className="flex-1" />
          <NotificationBell />
          <UserMenu name={user.fullName ?? user.email} email={user.email} planCode={user.planCode} isAdmin={user.isAdmin} />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
