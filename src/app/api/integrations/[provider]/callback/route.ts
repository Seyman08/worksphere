import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getEntitlements } from "@/lib/entitlements";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { encryptJson } from "@/server/crypto";
import { accountEmail, exchangeCode, type Provider } from "@/server/email/providers";
import { syncIntegration } from "@/server/email/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const url = new URL(request.url);
  const back = (q: string) => {
    const res = NextResponse.redirect(new URL(`/settings/email?${q}`, request.url));
    res.cookies.delete({ name: "oauth_state", path: "/api/integrations" });
    return res;
  };
  if (provider !== "gmail" && provider !== "outlook") return back("error=unknown_provider");
  if (url.searchParams.get("error")) return back("error=declined");

  // CSRF: the state must match the one we set for this browser.
  const cookie = request.cookies.get("oauth_state")?.value ?? "";
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  if (!code || !state || !same(cookie, `${provider}.${state}`)) return back("error=state");

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL("/login", request.url));
  if (!(await getEntitlements(supabase, data.user.id)).features.email_integrations) return back("error=plan");

  try {
    const tokens = await exchangeCode(provider as Provider, code);
    const address = await accountEmail(provider as Provider, tokens.access_token);
    const admin = createAdminClient();
    const { data: row, error } = await admin
      .from("email_integrations")
      .upsert(
        {
          user_id: data.user.id, provider, email_address: address, status: "active", token_ciphertext: encryptJson(tokens),
          token_expires_at: new Date(tokens.expires_at).toISOString(), scopes: [], last_error: null, revoked_at: null, connected_at: new Date().toISOString(),
        },
        { onConflict: "user_id,provider,email_address" },
      )
      .select("id, user_id, provider, token_ciphertext, last_synced_at")
      .single();
    if (error || !row) throw new Error(error?.message ?? "save failed");
    await admin.from("audit_logs").insert({ actor_id: data.user.id, action: "email.connected", entity_type: "email_integration", entity_id: row.id, metadata: { provider } });
    await syncIntegration(admin, row as Parameters<typeof syncIntegration>[1]);
    return back(`connected=${provider}`);
  } catch (e) {
    console.error("[integrations/callback]", provider, e);
    return back("error=failed");
  }
}
