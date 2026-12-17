import "server-only";
import { createHash } from "node:crypto";
import { bearerToken } from "@/lib/extension";
import { createAdminClient } from "@/lib/supabase/server";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Resolves the extension's connection code to a user. Revoked or unknown codes get null. */
export async function authenticateExtension(request: Request): Promise<{ userId: string; tokenId: string } | null> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("extension_tokens").select("id, user_id, revoked_at, last_used_at").eq("token_hash", hashToken(token)).maybeSingle();
  if (!data || data.revoked_at) return null;
  // Record use at most once a minute.
  if (!data.last_used_at || Date.now() - Date.parse(data.last_used_at as string) > 60_000) {
    await admin.from("extension_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  }
  return { userId: data.user_id as string, tokenId: data.id as string };
}
