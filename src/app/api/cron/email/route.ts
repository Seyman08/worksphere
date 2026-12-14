import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { withJobLog } from "@/server/jobs";
import { createAdminClient } from "@/lib/supabase/server";
import { syncAllIntegrations } from "@/server/email/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(request.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Syncs connected Gmail/Outlook inboxes. Requires CRON_SECRET. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!process.env.TOKEN_ENCRYPTION_KEY) return NextResponse.json({ ok: true, skipped: "TOKEN_ENCRYPTION_KEY not set" });
  try {
    const results = await withJobLog("email_sync", () => syncAllIntegrations(createAdminClient()));
    return NextResponse.json({ ok: true, synced: results.length, results });
  } catch (error) {
    console.error("[cron/email]", error);
    return NextResponse.json({ ok: false, error: "Sync failed" }, { status: 500 });
  }
}
