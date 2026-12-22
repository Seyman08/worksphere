"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { billingConfigured } from "@/lib/billing";
import { publicEnv } from "@/lib/env";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { visitorCurrency } from "@/server/location";
import { ensurePrice, stripe } from "./stripe";

const checkoutSchema = z.object({ plan: z.enum(["pro", "premium"]), interval: z.enum(["month", "year"]) });
const base = () => publicEnv.siteUrl.replace(/\/$/, "");

async function currentUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: sub } = await supabase.from("subscriptions").select("provider, provider_customer_id, provider_subscription_id, status").eq("user_id", data.user.id).maybeSingle();
  return { id: data.user.id, email: data.user.email ?? "", sub };
}

/** Starts Stripe Checkout. People who already pay are sent to the billing portal to switch plan. */
export async function startCheckout(input: unknown): Promise<ActionResult> {
  if (!billingConfigured()) return fail("Payments aren't set up on this site yet.");
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return fail("Choose a plan.");
  const user = await currentUser();
  if (!user) return fail("Your session has expired. Please sign in again.");
  if (user.sub?.provider === "stripe" && user.sub.provider_subscription_id) return openBillingPortal();

  let url: string | null;
  try {
    // Charged in the visitor's own currency (naira in Nigeria, pounds in the UK…).
    const currency = await visitorCurrency(user.id);
    const price = await ensurePrice(parsed.data.plan, parsed.data.interval, currency);
    let customer = user.sub?.provider === "stripe" ? user.sub.provider_customer_id : null;
    if (!customer) {
      const created = await stripe().customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `customer-${user.id}` });
      customer = created.id;
      // Users can't write their own subscription row; the server records the customer.
      await createAdminClient().from("subscriptions").update({ provider: "stripe", provider_customer_id: customer }).eq("user_id", user.id);
    }
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      success_url: `${base()}/settings/billing?success=1`,
      cancel_url: `${base()}/settings/billing?cancelled=1`,
    });
    url = session.url;
  } catch (error) {
    console.error("[billing] checkout", error);
    return fail("We couldn't start the payment. Please try again.");
  }
  if (!url) return fail("We couldn't start the payment. Please try again.");
  redirect(url);
}

/** Stripe's hosted page for changing plan, card, or cancelling. */
export async function openBillingPortal(): Promise<ActionResult> {
  if (!process.env.STRIPE_SECRET_KEY) return fail("Payments aren't set up on this site yet.");
  const user = await currentUser();
  if (!user) return fail("Your session has expired. Please sign in again.");
  if (user.sub?.provider !== "stripe" || !user.sub.provider_customer_id) return fail("You don't have a paid subscription to manage.");
  let url: string;
  try {
    const session = await stripe().billingPortal.sessions.create({ customer: user.sub.provider_customer_id, return_url: `${base()}/settings/billing` });
    url = session.url;
  } catch (error) {
    console.error("[billing] portal", error);
    return fail("We couldn't open billing. Please try again.");
  }
  redirect(url);
}
