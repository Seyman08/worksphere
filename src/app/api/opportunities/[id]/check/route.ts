import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { LIVE_BOARD_SOURCES, checkOne } from "@/server/liveness/run";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const RECENT_MS = 12 * 3_600_000;

/**
 * Checks one job is still open when someone opens it, unless it was checked
 * in the last 12 hours. Only for listings the signed-in person can see.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const { data: opp } = await supabase
    .from("opportunities")
    .select("id, status, submitted_by, apply_url, original_url, liveness_checked_at, liveness_result, source:opportunity_sources!opportunities_primary_source_id_fkey(key)")
    .eq("id", id)
    .maybeSingle();
  if (!opp) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (opp.status !== "active" || opp.submitted_by) return NextResponse.json({ result: opp.status === "active" ? "open" : "closed", cached: true });
  // Company live boards are proof already; their pages aren't checked.
  const src = (Array.isArray(opp.source) ? opp.source[0] : opp.source) as { key: string } | null;
  if (src && LIVE_BOARD_SOURCES.includes(src.key)) return NextResponse.json({ result: "open", cached: true });
  const age = opp.liveness_checked_at ? Date.now() - new Date(opp.liveness_checked_at).getTime() : Infinity;
  if (age < (opp.liveness_result === "unknown" ? 30 * 60_000 : RECENT_MS)) {
    return NextResponse.json({ result: opp.liveness_result, checkedAt: opp.liveness_checked_at, cached: true });
  }
  const l = await checkOne(createAdminClient(), opp);
  return NextResponse.json({ result: l.result, reason: l.reason, checkedAt: new Date().toISOString() });
}
