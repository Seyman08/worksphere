import type { Metadata } from "next";
import Link from "next/link";
import { billingConfigured } from "@/lib/billing";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { userHasFeature } from "@/lib/entitlements";
import { InstallApp, PushToggle } from "@/components/pwa/app-controls";
import { AccountForm, DangerZone, NotificationForm, SessionsCard } from "./settings-forms";
import { TelegramCard } from "./telegram-card";
import { telegramConfigured } from "@/server/telegram/send";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const { data: prefs } = await supabase
    .from("notification_preferences")
    .select("in_app_enabled, email_enabled, browser_enabled, email_digest")
    .eq("user_id", user.id)
    .maybeSingle();

  const [{ data: tg }, telegramAllowed] = await Promise.all([
    supabase.from("telegram_links").select("enabled, username, morning_pack").eq("user_id", user.id).maybeSingle(),
    userHasFeature(createAdminClient(), user.id, "telegram").catch(() => false),
  ]);

  return (
    <>
      <PageHeader title="Settings" description="Your account, notifications and privacy." />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Signed in as {user.email}.</CardDescription>
          </CardHeader>
          <CardContent>
            <AccountForm defaults={{ fullName: user.fullName ?? "", primaryMode: user.primaryMode ?? "multiple" }} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Password</CardTitle>
            <CardDescription>We&apos;ll email you a secure link to choose a new password.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/forgot-password" className={buttonVariants({ variant: "secondary" })}>
              Change password
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notifications</CardTitle>
            <CardDescription>Choose how we tell you about reminders and updates.</CardDescription>
          </CardHeader>
          <CardContent>
            <NotificationForm
              defaults={{
                inApp: prefs?.in_app_enabled ?? true,
                email: prefs?.email_enabled ?? true,
                browser: prefs?.browser_enabled ?? false,
                emailDigest: (prefs?.email_digest as "instant" | "daily" | "weekly" | "off") ?? "instant",
              }}
            />
          </CardContent>
        </Card>

        <Card id="telegram">
          <CardHeader>
            <CardTitle>Telegram</CardTitle>
            <CardDescription>Job alerts, reminders and employer replies in Telegram. Part of Pro and Premium.</CardDescription>
          </CardHeader>
          <CardContent>
            <TelegramCard available={telegramConfigured()} premium={telegramAllowed} linked={Boolean(tg)} enabled={tg?.enabled ?? false} morningPack={(tg?.morning_pack as boolean | undefined) ?? true} username={(tg?.username as string | null) ?? null} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Phone app and notifications</CardTitle>
            <CardDescription>Install Worksphere on your phone or computer like an app, and get reminders, job alerts and job emails as notifications.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <InstallApp />
            <PushToggle publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null} />
            <p className="text-xs text-ink-faint">Notifications are turned on per device. Turn them on on each phone or computer you use.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{billingConfigured() ? "Plan" : "Your account"}</CardTitle>
            <CardDescription>
              {billingConfigured() ? (
                <>
                  You&apos;re on the <span className="capitalize">{user.planCode}</span> plan.
                </>
              ) : (
                "Worksphere is free for now, with every feature switched on."
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {billingConfigured() ? (
                <Link href="/settings/billing" className={buttonVariants({ variant: "secondary" })}>
                  Plans and billing
                </Link>
              ) : null}
              <Link href="/settings/email" className={buttonVariants({ variant: "secondary" })}>
                Email forwarding and inbox
              </Link>
              <Link href="/settings/extension" className={buttonVariants({ variant: "secondary" })}>
                Browser extension
              </Link>
            </div>
          </CardContent>
        </Card>

        <SessionsCard />

        <Card>
          <CardHeader>
            <CardTitle>Your data</CardTitle>
            <CardDescription>
              Download everything you&apos;ve stored with us as a JSON file. Read how we use it in our{" "}
              <Link href="/legal/privacy" className="text-brand-700 hover:underline">
                privacy policy
              </Link>
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* A plain link so the browser handles the file download. */}
            <a href="/api/account/export" className={buttonVariants({ variant: "secondary" })} download>
              Download my data
            </a>
          </CardContent>
        </Card>

        <DangerZone email={user.email} />
      </div>
    </>
  );
}
