import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { authorizeUrl, providerConfigured, type Provider } from "@/server/email/providers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const back = (reason: string) => NextResponse.redirect(new URL(`/settings/email?error=${reason}`, request.url));
  if (provider !== "gmail" && provider !== "outlook") return back("unknown_provider");
  if (!providerConfigured(provider as Provider)) return back("not_configured");

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL("/login", request.url));
  if (!(await getEntitlements(supabase, data.user.id)).features.email_integrations) return back("plan");

  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(provider as Provider, state));
  res.cookies.set("oauth_state", `${provider}.${state}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/integrations" });
  return res;
}
