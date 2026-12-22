import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Minus } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { billingConfigured } from "@/lib/billing";
import { planPrice, yearlySaving, type PaidPlan } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import { visitorCurrency } from "@/server/location";
import { cn } from "@/lib/utils";
import { ManageBillingButton, UpgradeButton } from "./billing-buttons";

export const metadata: Metadata = { title: "Plans and billing" };

type Plan = { code: string; name: string; description: string | null; price_monthly_minor: number; price_annual_minor: number; currency: string; limits: Record<string, number>; features: Record<string, boolean> };

const LIMITS: [string, string][] = [
  ["saved_opportunities", "Saved opportunities"],
  ["active_applications", "Active applications and projects"],
  ["document_storage_mb", "Document storage"],
  ["profile_variants", "Profile versions"],
  ["ai_generations_monthly", "AI drafts a month"],
];
const FEATURES: [string, string][] = [
  ["ai_cv", "AI CV review, tailoring and cover letters"],
  ["ai_proposals", "AI freelance proposals"],
  ["reminders", "Reminders"],
  ["analytics", "Full insights"],
  ["email_integrations", "Gmail and Outlook connect"],
];

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ success?: string; cancelled?: string }> }) {
  const user = await requireOnboardedUser();
  const { success, cancelled } = await searchParams;
  const supabase = await createClient();
  const [{ data: plans }, { data: sub }] = await Promise.all([
    supabase.from("subscription_plans").select("code, name, description, price_monthly_minor, price_annual_minor, currency, limits, features").eq("is_active", true).order("sort_order"),
    supabase.from("subscriptions").select("status, billing_interval, current_period_end, cancel_at_period_end, provider, provider_subscription_id, plan:subscription_plans(code, name)").eq("user_id", user.id).maybeSingle(),
  ]);
  const current = (Array.isArray(sub?.plan) ? sub?.plan[0] : sub?.plan) as { code: string; name: string } | undefined;
  const paying = sub?.provider === "stripe" && Boolean(sub.provider_subscription_id);
  const configured = billingConfigured();
  const currency = await visitorCurrency(user.id);

  return (
    <>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Settings
      </Link>
      <PageHeader title="Plans and billing" description="Prices are shown in your local currency. Payments are handled by Stripe. We never see or store your card details." />

      {success ? <Alert tone="success" className="mb-4">Thanks! Your payment went through. Your new plan can take a few seconds to appear; refresh if it hasn&apos;t yet.</Alert> : null}
      {cancelled ? <Alert tone="info" className="mb-4">Payment cancelled. You haven&apos;t been charged.</Alert> : null}
      {!configured ? <Alert tone="info" className="mb-4">Worksphere is free for now: every feature is switched on for everyone, so there&apos;s nothing to buy yet.</Alert> : null}
      {sub?.status === "past_due" || sub?.status === "unpaid" ? (
        <Alert tone="warning" className="mb-4">Your last payment didn&apos;t go through. Update your card in Manage billing to keep your plan.</Alert>
      ) : null}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Your plan: {current?.name ?? "Free"}</CardTitle>
          <CardDescription>
            {paying && sub?.current_period_end
              ? sub.cancel_at_period_end
                ? `Ends on ${new Date(sub.current_period_end).toLocaleDateString("en-GB", { dateStyle: "long" })}. You'll move to Free after that.`
                : `Renews ${sub.billing_interval === "year" ? "yearly" : "monthly"} on ${new Date(sub.current_period_end).toLocaleDateString("en-GB", { dateStyle: "long" })}.`
              : sub?.provider === "manual"
                ? "Set by an administrator."
                : "No payment needed."}
          </CardDescription>
        </CardHeader>
        {paying ? (
          <CardContent>
            <ManageBillingButton />
            <p className="mt-2 text-xs text-ink-faint">Change plan, update your card, download invoices or cancel.</p>
          </CardContent>
        ) : null}
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {((plans ?? []) as Plan[]).map((p) => {
          const isCurrent = (current?.code ?? "free") === p.code;
          return (
            <Card key={p.code} className={cn(isCurrent && "border-brand-600 ring-1 ring-brand-600")}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {p.name}
                  {isCurrent ? <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-700">Current</span> : null}
                </CardTitle>
                <p className="text-2xl font-semibold">
                  {p.code === "free" ? "Free" : planPrice(p.code as PaidPlan, "month", currency).label}
                  {p.code !== "free" ? <span className="text-sm font-normal text-ink-soft"> / month</span> : null}
                </p>
                {p.code !== "free" ? <p className="text-sm text-ink-soft">or {planPrice(p.code as PaidPlan, "year", currency).label} a year (save {yearlySaving(p.code as PaidPlan, currency)}%)</p> : null}
                {p.description ? <CardDescription>{p.description}</CardDescription> : null}
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1.5 text-sm">
                  {LIMITS.map(([k, label]) => (
                    <li key={k} className="flex justify-between gap-2">
                      <span className="text-ink-soft">{label}</span>
                      <span className="tabular-nums">{k === "document_storage_mb" ? (p.limits[k]! >= 1024 ? `${p.limits[k]! / 1024} GB` : `${p.limits[k]} MB`) : (p.limits[k] ?? 0).toLocaleString("en-GB")}</span>
                    </li>
                  ))}
                  {FEATURES.map(([k, label]) => (
                    <li key={k} className="flex items-start gap-2">
                      {p.features[k] ? <Check className="mt-0.5 size-4 shrink-0 text-success-600" aria-label="Included" /> : <Minus className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-label="Not included" />}
                      <span className={p.features[k] ? undefined : "text-ink-faint"}>{label}</span>
                    </li>
                  ))}
                </ul>
                {p.code !== "free" && !isCurrent && configured ? (
                  paying ? (
                    <p className="text-sm text-ink-soft">Use Manage billing above to switch.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <UpgradeButton plan={p.code as "pro" | "premium"} interval="month" label="Pay monthly" />
                      {p.price_annual_minor ? <UpgradeButton plan={p.code as "pro" | "premium"} interval="year" label="Pay yearly" variant="secondary" /> : null}
                    </div>
                  )
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
