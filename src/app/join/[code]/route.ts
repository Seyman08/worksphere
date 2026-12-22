import { NextResponse, type NextRequest } from "next/server";
import { REF_COOKIE, validRef } from "@/server/referrals/claim";

/** A friend's invite link: remember who invited them, then go to sign-up. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const signup = new URL("/signup", request.url);
  const res = NextResponse.redirect(signup);
  const c = code.toLowerCase();
  if (validRef(c)) res.cookies.set(REF_COOKIE, c, { httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 30, path: "/" });
  return res;
}
