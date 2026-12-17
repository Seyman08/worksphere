import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { CopyAddress, IntegrationActions, RotateAddress } from "@/components/email/email-controls";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { providerConfigured } from "@/server/email/providers";

export const metadata: Metadata = { title: "Email" };

const ERRORS: Record<string, string> = {
  plan: "Connecting Gmail or Outlook is part of the Premium plan.",
  not_configured: "Gmail and Outlook connect isn't switched on for this site yet.",
  declined: "You didn't give permission, so nothing was connected.",
  state: "That sign-in link expired. Please try again.",
  failed: "We couldn't finish connecting. Please try again.",
  unknown_provider: "Unknown email provider.",
};

export default async function EmailSettingsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const user = await requireOnboardedUser();
  const { connected, error } = await searchParams;
  const supabase = await createClient();
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim();
  const inboundReady = Boolean(domain && process.env.INBOUND_EMAIL_SECRET);
  const [token, { data: integrations }, entitlements] = await Promise.all([
    inboundReady ? supabase.rpc("my_inbound_token").then((r) => r.data as string | null) : Promise.resolve(null),
    supabase.from("email_integrations").select("id, provider, email_address, status, last_synced_at, last_error").eq("user_id", user.id).order("connected_at"),
    getEntitlements(supabase, user.id),
  ]);
  // INBOUND_EMAIL_DOMAIN is either your own domain ("in.example.com") or a
  // provider's inbound address ("abc123@inbound.postmarkapp.com", which uses +token).
  const address = token && domain ? (domain.includes("@") ? domain.replace("@", `+${token}@`) : `${token}@${domain}`) : null;
  const premium = Boolean(entitlements.features.email_integrations);

  return (
    <>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Settings
      </Link>
      <PageHeader title="Email" description="Let Worksphere spot interview invites, rejections and other job emails and file them with the right application." />
      {connected ? <Alert tone="success" className="mb-4">Connected. We&apos;ve checked your last two weeks of email for job messages.</Alert> : null}
      {error ? <Alert tone="error" className="mb-4">{ERRORS[error] ?? "Something went wrong."}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your forwarding address</CardTitle>
            <CardDescription>Forward job emails here from any email account. Only you have this address.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {address ? (
              <>
                <CopyAddress address={address} />
                <div className="space-y-1 text-ink-soft">
                  <p className="font-medium text-ink">To forward automatically from Gmail</p>
                  <ol className="list-decimal space-y-0.5 pl-5">
                    <li>In Gmail, open Settings → See all settings → Forwarding and POP/IMAP.</li>
                    <li>Click Add a forwarding address and paste the address above.</li>
                    <li>Gmail sends a confirmation code. It appears under the bell here; paste it into Gmail.</li>
                    <li>Then create a filter (e.g. emails containing &ldquo;interview OR application OR unfortunately&rdquo;) and choose Forward it to this address.</li>
                  </ol>
                  <p>Or just forward individual emails by hand.</p>
                </div>
                <RotateAddress />
              </>
            ) : (
              <Alert tone="info">Email forwarding isn&apos;t switched on for this site yet.</Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Connect your inbox</CardTitle>
            <CardDescription>
              Read-only. We only look for emails that mention a company, job title or contact you track on Worksphere and talk about an application, interview, role or offer. Everything else is ignored. Nothing is sent, deleted or changed.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {(integrations ?? []).map((i) => (
              <div key={i.id} className="space-y-2 rounded-lg border border-line p-3">
                <p className="flex items-center gap-2 font-medium">
                  <Mail className="size-4" aria-hidden /> {i.email_address} <span className="text-xs font-normal text-ink-faint">({i.provider === "gmail" ? "Gmail" : "Outlook"})</span>
                </p>
                <p className="text-xs text-ink-faint">
                  {i.status === "active" ? (i.last_synced_at ? `Last checked ${new Date(i.last_synced_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "Waiting for first check") : (i.last_error ?? "Needs attention")}
                </p>
                <IntegrationActions id={i.id} />
              </div>
            ))}
            {premium ? (
              <div className="flex flex-wrap gap-2">
                {(["gmail", "outlook"] as const).map((p) =>
                  providerConfigured(p) ? (
                    <a key={p} href={`/api/integrations/${p}/start`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      Connect {p === "gmail" ? "Gmail" : "Outlook"}
                    </a>
                  ) : (
                    <span key={p} className="text-xs text-ink-faint">
                      {p === "gmail" ? "Gmail" : "Outlook"} connect isn&apos;t switched on for this site yet.
                    </span>
                  ),
                )}
              </div>
            ) : (
              <Alert tone="info">
                Connecting Gmail or Outlook is part of the Premium plan.{" "}
                <Link href="/settings/billing" className="underline">
                  See plans
                </Link>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
