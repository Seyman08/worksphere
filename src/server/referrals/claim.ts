import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";

export const REF_COOKIE = "ws_ref";
export const validRef = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9]{6,16}$/.test(s);

/**
 * After someone confirms their email or signs in with Google: if they came
 * from a friend's invite link (kept on their account at sign-up, or in a
 * cookie), record who invited them. Safe to call every time; it only counts once.
 */
export async function claimReferral(supabase: SupabaseClient, request: NextRequest, response: NextResponse) {
  try {
    const { data } = await supabase.auth.getUser();
    const fromAccount = data.user?.user_metadata?.ref;
    const fromCookie = request.cookies.get(REF_COOKIE)?.value;
    const code = validRef(fromAccount) ? fromAccount : validRef(fromCookie) ? fromCookie : null;
    if (code) await supabase.rpc("claim_referral", { p_code: code });
    if (fromCookie) response.cookies.delete(REF_COOKIE);
  } catch (e) {
    console.error("[referral]", e);
  }
  return response;
}
