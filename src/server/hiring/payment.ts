import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { stripe } from "@/server/billing/stripe";
import { notifyUser } from "./notify";

/**
 * Publishes a post once Stripe says its checkout was paid. Called from the
 * webhook and when the employer lands back on the post page (whichever comes
 * first); running twice is harmless.
 */
export async function activatePaidPost(admin: SupabaseClient, session: Pick<Stripe.Checkout.Session, "id" | "payment_status" | "metadata">): Promise<boolean> {
  const postId = session.metadata?.job_post_id;
  if (session.metadata?.kind !== "job_post" || !postId || session.payment_status !== "paid") return false;
  const { data: before } = await admin.from("job_posts").select("status, employer_id, title").eq("id", postId).maybeSingle();
  if (!before) return false;
  if (before.status === "live") return true;
  const { error } = await admin.rpc("activate_job_post", { p_post: postId, p_payment_reference: session.id });
  if (error) {
    console.error("[hiring] activate", error.message);
    return false;
  }
  await notifyUser(admin, before.employer_id as string, {
    title: `"${before.title as string}" is live`,
    body: "People can now find it on Discover and apply.",
    link: `/hiring/${postId}`,
  });
  return true;
}

/** Looks a checkout up with Stripe itself (never trusts the URL). */
export async function activateFromSessionId(admin: SupabaseClient, sessionId: string, postId: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId) || !process.env.STRIPE_SECRET_KEY) return false;
  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    if (session.metadata?.job_post_id !== postId) return false;
    return await activatePaidPost(admin, session);
  } catch (error) {
    console.error("[hiring] check session", error);
    return false;
  }
}
