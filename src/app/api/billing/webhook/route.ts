import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/server";
import { stripe } from "@/server/billing/stripe";
import { applyStripeSubscription } from "@/server/billing/sync";
import { activatePaidPost } from "@/server/hiring/payment";

export const dynamic = "force-dynamic";

const HANDLED = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.payment_failed",
  "invoice.paid",
]);

function subscriptionIdOf(event: Stripe.Event): string | null {
  const o = event.data.object as unknown as Record<string, unknown>;
  if (event.type.startsWith("customer.subscription.")) return o.id as string;
  if (event.type === "checkout.session.completed") return typeof o.subscription === "string" ? o.subscription : ((o.subscription as { id?: string } | null)?.id ?? null);
  if (event.type.startsWith("invoice.")) {
    const parent = o.parent as { subscription_details?: { subscription?: string | { id: string } } } | null;
    const s = parent?.subscription_details?.subscription ?? (o.subscription as string | { id: string } | undefined);
    return typeof s === "string" ? s : (s?.id ?? null);
  }
  return null;
}

/** Stripe webhook. The signature is checked before anything else. */
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Billing not configured" }, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(await request.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  if (!HANDLED.has(event.type)) return NextResponse.json({ received: true, ignored: event.type });

  const admin = createAdminClient();
  const subId = subscriptionIdOf(event);
  try {
    // One-off payment for a job post.
    if (event.type.startsWith("checkout.session.")) {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.kind === "job_post") {
        const ok = await activatePaidPost(admin, session);
        if (!ok && session.payment_status === "paid") throw new Error(`Paid job post ${session.metadata.job_post_id} could not be published`);
      }
    }
    if (subId) {
      const sub = await stripe().subscriptions.retrieve(subId);
      await applyStripeSubscription(admin, sub as unknown as Parameters<typeof applyStripeSubscription>[1]);
    }
    // Record only after success, so a failed attempt is retried by Stripe.
    await admin.from("billing_events").upsert({ id: event.id, type: event.type }, { onConflict: "id", ignoreDuplicates: true });
  } catch (error) {
    console.error("[billing] webhook", event.type, error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
