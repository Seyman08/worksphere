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
  // How Discover search is doing (time taken, or the database's error message).
  let search: { ok: boolean; ms?: number; error?: string } = { ok: false };
  if (database) {
    const started = Date.now();
    try {
      const { error } = await createAdminClient().rpc("search_opportunities", { p_limit: 20 });
      search = error ? { ok: false, ms: Date.now() - started, error: error.message.slice(0, 200) } : { ok: true, ms: Date.now() - started };
    } catch (e) {
      search = { ok: false, ms: Date.now() - started, error: e instanceof Error ? e.message.slice(0, 200) : "unknown" };
    }
  }
  const body = {
    ok: database,
    database,
    search,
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
