import { NextResponse } from "next/server";
import { billingConfigured } from "@/lib/billing";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { isAiConfigured } from "@/server/ai/provider";
import { emailConfigured } from "@/server/reminders/email";

export const dynamic = "force-dynamic";

/** For uptime monitors. Reports what's switched on, never any secret values. */
export async function GET() {
  let database = false;
  if (isSupabaseConfigured()) {
    try {
      const { error } = await createAdminClient().from("subscription_plans").select("id", { head: true, count: "exact" });
      database = !error;
    } catch {
      database = false;
    }
  }
  const body = {
    ok: database,
    database,
    features: {
      ai: isAiConfigured(),
      billing: billingConfigured(),
      reminderEmails: emailConfigured(),
      emailForwarding: Boolean(process.env.INBOUND_EMAIL_DOMAIN && process.env.INBOUND_EMAIL_SECRET),
      gmail: Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.TOKEN_ENCRYPTION_KEY),
      outlook: Boolean(process.env.MICROSOFT_OAUTH_CLIENT_ID && process.env.TOKEN_ENCRYPTION_KEY),
      cron: Boolean(process.env.CRON_SECRET),
    },
  };
  return NextResponse.json(body, { status: database ? 200 : 503, headers: { "cache-control": "no-store" } });
}
