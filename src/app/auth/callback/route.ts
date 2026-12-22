import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/validation/auth";
import { claimReferral } from "@/server/referrals/claim";

/** OAuth (Google) return URL. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return claimReferral(supabase, request, NextResponse.redirect(new URL(next, request.url)));
  }

  const failure = new URL("/login", request.url);
  failure.searchParams.set("error", "oauth_failed");
  return NextResponse.redirect(failure);
}
