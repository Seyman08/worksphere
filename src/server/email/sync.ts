import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptJson, encryptJson } from "@/server/crypto";
import { gmailQueryTerms } from "@/lib/email-intel";
import { pushPending } from "@/server/push/send";
import { ingestEmail, loadMatchTargets } from "./ingest";
import { freshTokens, recentMessages, ReauthRequired, type Provider, type Tokens } from "./providers";

type Integration = { id: string; user_id: string; provider: Provider; token_ciphertext: string | null; last_synced_at: string | null };

/** Reads new inbox messages for one connection and keeps only job-related ones. */
export async function syncIntegration(admin: SupabaseClient, integration: Integration) {
  const counts = { stored: 0, skipped: 0, duplicate: 0 };
  try {
    if (!integration.token_ciphertext) throw new ReauthRequired("No tokens");
    const { tokens, refreshed } = await freshTokens(integration.provider, decryptJson<Tokens>(integration.token_ciphertext));
    if (refreshed) await admin.from("email_integrations").update({ token_ciphertext: encryptJson(tokens), token_expires_at: new Date(tokens.expires_at).toISOString() }).eq("id", integration.id);

    // First sync looks back 14 days; after that, from the last sync (with an hour of overlap).
    const since = integration.last_synced_at ? new Date(Date.parse(integration.last_synced_at) - 3_600_000) : new Date(Date.now() - 14 * 86_400_000);
    const startedAt = new Date().toISOString();
    const targets = await loadMatchTargets(admin, integration.user_id);
    // Nothing tracked yet means nothing to cross-reference: don't read the inbox.
    const terms = gmailQueryTerms(targets);
    const emails = terms ? await recentMessages(integration.provider, tokens.access_token, since, { gmailTerms: terms }) : [];
    for (const email of emails) {
      const r = await ingestEmail(admin, integration.user_id, email, { origin: integration.provider, integrationId: integration.id, keepAll: false, targets });
      if (r === "stored") counts.stored++;
      else if (r === "duplicate") counts.duplicate++;
      else counts.skipped++;
    }
    await admin.from("email_integrations").update({ status: "active", last_synced_at: startedAt, last_error: null }).eq("id", integration.id);
    if (counts.stored) await pushPending(admin, integration.user_id).catch(() => null);
    return { ok: true as const, ...counts };
  } catch (error) {
    const reauth = error instanceof ReauthRequired;
    await admin
      .from("email_integrations")
      .update({ status: reauth ? "reauth_required" : "error", last_error: reauth ? "Reconnect your account to keep syncing." : String((error as Error).message).slice(0, 300) })
      .eq("id", integration.id);
    if (!reauth) console.error("[email/sync]", integration.provider, error);
    return { ok: false as const, reauth, ...counts };
  }
}

export async function syncAllIntegrations(admin: SupabaseClient, limit = 50) {
  const { data } = await admin
    .from("email_integrations")
    .select("id, user_id, provider, token_ciphertext, last_synced_at")
    .in("status", ["active", "error"])
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  const results = [];
  for (const i of (data ?? []) as Integration[]) results.push({ id: i.id, ...(await syncIntegration(admin, i)) });
  return results;
}
