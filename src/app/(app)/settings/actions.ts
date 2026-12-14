"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { NotConfiguredError } from "@/lib/env";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { accountSchema, deleteAccountSchema, notificationPrefsSchema } from "@/lib/validation/settings";

async function currentUserId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null, email: data.user?.email ?? null };
}

export async function updateAccount(input: unknown): Promise<ActionResult> {
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  const { supabase, userId } = await currentUserId();
  if (!userId) return fail("Your session has expired. Please sign in again.");

  const { error } = await supabase
    .from("users")
    .update({ full_name: parsed.data.fullName, primary_mode: parsed.data.primaryMode })
    .eq("id", userId);
  if (error) return fail("We couldn't save your changes. Please try again.");
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

export async function updateNotificationPrefs(input: unknown): Promise<ActionResult> {
  const parsed = notificationPrefsSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.");
  const { supabase, userId } = await currentUserId();
  if (!userId) return fail("Your session has expired. Please sign in again.");

  const { error } = await supabase
    .from("notification_preferences")
    .update({
      in_app_enabled: parsed.data.inApp,
      email_enabled: parsed.data.email,
      browser_enabled: parsed.data.browser,
      email_digest: parsed.data.emailDigest,
    })
    .eq("user_id", userId);
  if (error) return fail("We couldn't save your notification settings. Please try again.");
  return { ok: true, message: "Notification settings saved." };
}

export async function signOutEverywhere(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}

/**
 * Permanently deletes the account: stored files first, then the auth user,
 * which cascades to every row the user owns.
 */
export async function deleteAccount(input: unknown): Promise<ActionResult> {
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success) return fail("Type your email address to confirm.");
  const { userId, email } = await currentUserId();
  if (!userId || !email) return fail("Your session has expired. Please sign in again.");
  if (parsed.data.confirmEmail !== email.toLowerCase()) return fail("The email you typed doesn't match your account.");

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    if (e instanceof NotConfiguredError)
      return fail("Account deletion isn't available yet because the server isn't fully configured. Please contact support.");
    throw e;
  }

  // Stop any paid subscription first, so nobody is charged for a deleted account.
  const { data: sub } = await admin.from("subscriptions").select("provider, provider_subscription_id").eq("user_id", userId).maybeSingle();
  if (sub?.provider === "stripe" && sub.provider_subscription_id) {
    try {
      const { stripe } = await import("@/server/billing/stripe");
      await stripe().subscriptions.cancel(sub.provider_subscription_id as string);
    } catch (e) {
      console.error("[account] cancel subscription", e);
      return fail("We couldn't cancel your paid subscription, so your account wasn't deleted. Cancel it in Plans and billing, then try again.");
    }
  }

  for (const bucket of ["documents", "avatars"]) {
    const paths = await listAllFiles(admin, bucket, userId);
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) return fail("We couldn't remove your files, so your account wasn't deleted. Please try again.");
    }
  }

  await admin.from("audit_logs").insert({ actor_id: userId, action: "account.deleted", entity_type: "user", entity_id: userId });
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return fail("We couldn't delete your account. Please try again.");

  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?account=deleted");
}

async function listAllFiles(admin: ReturnType<typeof createAdminClient>, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  const { data } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  for (const item of data ?? []) {
    const path = `${prefix}/${item.name}`;
    // Folders have no id in the Storage list response.
    if (item.id) out.push(path);
    else out.push(...(await listAllFiles(admin, bucket, path)));
  }
  return out;
}
