"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { TOKEN_PREFIX } from "@/lib/extension";
import { createClient } from "@/lib/supabase/server";
import { hashToken } from "./auth";

const MAX_TOKENS = 10;

/** Creates a connection code. The code is returned once and never stored. */
export async function createExtensionToken(nameInput: unknown): Promise<ActionResult<{ token: string }>> {
  const name = z.string().trim().min(1).max(80).catch("Browser").parse(nameInput);
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Your session has expired. Please sign in again.");
  const { count } = await supabase.from("extension_tokens").select("id", { count: "exact", head: true }).eq("user_id", auth.user.id).is("revoked_at", null);
  if ((count ?? 0) >= MAX_TOKENS) return fail(`You can have up to ${MAX_TOKENS} connected browsers. Disconnect one first.`);
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const { error } = await supabase.from("extension_tokens").insert({ user_id: auth.user.id, name, token_hash: hashToken(token), token_prefix: token.slice(0, 10) });
  if (error) {
    console.error("[extension] token", error);
    return fail("We couldn't create a code. Please try again.");
  }
  revalidatePath("/settings/extension");
  return { ok: true, data: { token } };
}

export async function revokeExtensionToken(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return fail("That connection no longer exists.");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Your session has expired. Please sign in again.");
  const { error } = await supabase.from("extension_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("user_id", auth.user.id);
  if (error) return fail("We couldn't disconnect it. Please try again.");
  revalidatePath("/settings/extension");
  return { ok: true, message: "Disconnected. That browser can no longer save to your account." };
}
