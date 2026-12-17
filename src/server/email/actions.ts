"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { classify, decideEmail, SUGGESTED_STATUS, type Classification, type MatchTarget } from "@/lib/email-intel";
import { isValidStatus, type PipelineKind } from "@/lib/pipeline";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { decryptJson } from "@/server/crypto";
import { revoke, type Provider, type Tokens } from "./providers";
import { syncIntegration } from "./sync";

const idSchema = z.uuid();
const EXPIRED = "Your session has expired. Please sign in again.";

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

function refresh(appId?: string | null) {
  revalidatePath("/emails");
  if (appId) for (const b of ["/applications", "/freelance"]) revalidatePath(`${b}/${appId}`);
}

/** Links an email to one of the user's applications (confirming a suggestion, or choosing another). */
export async function linkEmail(emailId: string, applicationId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(emailId).success || !idSchema.safeParse(applicationId).success) return fail("Choose an application.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: app } = await supabase.from("applications").select("id").eq("id", applicationId).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (!app) return fail("That application no longer exists.");
  const { data: email, error } = await supabase
    .from("communication_records")
    .update({ application_id: applicationId, review_status: "confirmed" })
    .eq("id", emailId)
    .eq("user_id", userId)
    .select("subject, counterpart_name, counterpart_email")
    .single();
  if (error || !email) return fail("We couldn't link that email. Please try again.");
  await supabase.from("application_events").insert({
    application_id: applicationId, user_id: userId, event_type: "email_received", origin: "manual",
    title: `Email from ${email.counterpart_name ?? email.counterpart_email ?? "contact"}`, detail: (email.subject as string | null)?.slice(0, 300) ?? null,
  });
  refresh(applicationId);
  return { ok: true, message: "Linked." };
}

export async function dismissEmail(emailId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(emailId).success) return fail("That email no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  await supabase.from("communication_records").update({ review_status: "dismissed" }).eq("id", emailId).eq("user_id", userId);
  refresh();
  return { ok: true, message: "Dismissed." };
}

export async function deleteEmail(emailId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(emailId).success) return fail("That email no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data } = await supabase.from("communication_records").delete().eq("id", emailId).eq("user_id", userId).select("application_id").maybeSingle();
  refresh(data?.application_id as string | null);
  return { ok: true, message: "Deleted." };
}

/** Moves the linked application to the status the email suggests (only when the user clicks). */
export async function applyEmailStatus(emailId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(emailId).success) return fail("That email no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: email } = await supabase.from("communication_records").select("application_id, classification").eq("id", emailId).eq("user_id", userId).maybeSingle();
  if (!email?.application_id) return fail("Link this email to an application first.");
  const { data: app } = await supabase.from("applications").select("kind, status").eq("id", email.application_id).eq("user_id", userId).maybeSingle();
  const next = app ? SUGGESTED_STATUS[email.classification as Classification]?.[app.kind as PipelineKind] : undefined;
  if (!app || !next || !isValidStatus(app.kind as PipelineKind, next)) return fail("There's no status to suggest for this email.");
  if (app.status === next) return { ok: true, message: "Already up to date." };
  const { error } = await supabase.from("applications").update({ status: next }).eq("id", email.application_id).eq("user_id", userId);
  if (error) return fail("We couldn't update the application. Please try again.");
  refresh(email.application_id as string);
  return { ok: true, message: "Status updated." };
}

export async function rotateForwardingAddress(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.rpc("my_inbound_token", { p_rotate: true });
  if (error) return fail("We couldn't create a new address. Please try again.");
  revalidatePath("/settings/email");
  return { ok: true, message: "New address created. The old one no longer works, so update your forwarding." };
}

export async function syncNow(integrationId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(integrationId).success) return fail("That connection no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: own } = await supabase.from("email_integrations").select("id, last_synced_at").eq("id", integrationId).eq("user_id", userId).maybeSingle();
  if (!own) return fail("That connection no longer exists.");
  if (own.last_synced_at && Date.now() - Date.parse(own.last_synced_at as string) < 5 * 60_000) return fail("Synced in the last 5 minutes. Try again shortly.");
  const admin = createAdminClient();
  const { data: row } = await admin.from("email_integrations").select("id, user_id, provider, token_ciphertext, last_synced_at").eq("id", integrationId).single();
  const r = await syncIntegration(admin, row as Parameters<typeof syncIntegration>[1]);
  revalidatePath("/settings/email");
  revalidatePath("/emails");
  if (!r.ok) return fail(r.reauth ? "Access expired. Disconnect and connect again." : "Sync failed. Please try again later.");
  return { ok: true, message: r.stored ? `Found ${r.stored} new job email${r.stored === 1 ? "" : "s"}.` : "No new job emails." };
}

/** Disconnects and revokes access. Emails already imported stay unless deleted. */
export async function disconnectIntegration(integrationId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(integrationId).success) return fail("That connection no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: own } = await supabase.from("email_integrations").select("id").eq("id", integrationId).eq("user_id", userId).maybeSingle();
  if (!own) return fail("That connection no longer exists.");
  const admin = createAdminClient();
  const { data: row } = await admin.from("email_integrations").select("provider, token_ciphertext").eq("id", integrationId).single();
  if (row?.token_ciphertext && process.env.TOKEN_ENCRYPTION_KEY) {
    try {
      await revoke(row.provider as Provider, decryptJson<Tokens>(row.token_ciphertext as string));
    } catch {
      /* best effort */
    }
  }
  await admin.from("email_integrations").delete().eq("id", integrationId);
  await admin.from("audit_logs").insert({ actor_id: userId, action: "email.disconnected", entity_type: "email_integration", entity_id: integrationId, metadata: { provider: row?.provider } });
  revalidatePath("/settings/email");
  return { ok: true, message: "Disconnected." };
}

/**
 * Re-checks emails imported from Gmail/Outlook that you haven't linked yet,
 * using the current rules, and removes the ones that aren't about anything you
 * track. Emails you linked yourself, and forwarded emails, are never touched.
 */
export async function cleanUpImportedEmails(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const [{ data: rows }, { data: apps }] = await Promise.all([
    supabase
      .from("communication_records")
      .select("id, subject, body, counterpart_email, counterpart_name, occurred_at")
      .eq("user_id", userId)
      .in("origin", ["gmail", "outlook"])
      .in("review_status", ["suggested", "unmatched", "dismissed"])
      .limit(2000),
    supabase.from("applications").select("id, kind, title, organisation_name, contact_email, status").eq("user_id", userId).is("deleted_at", null).limit(500),
  ]);
  const targets = (apps ?? []) as MatchTarget[];
  const remove: string[] = [];
  let kept = 0;
  for (const r of rows ?? []) {
    const msg = { fromEmail: (r.counterpart_email as string | null) ?? "", fromName: r.counterpart_name as string | null, subject: (r.subject as string | null) ?? "", text: (r.body as string | null) ?? "", date: r.occurred_at as string };
    const d = decideEmail(msg, targets);
    if (!d.keep) {
      remove.push(r.id as string);
      continue;
    }
    const c = classify(msg);
    await supabase
      .from("communication_records")
      .update({
        classification: c.classification,
        classification_reason: c.reason,
        suggested_application_id: d.match?.id ?? null,
        match_reason: d.match?.reason ?? null,
        review_status: d.match ? "suggested" : "unmatched",
      })
      .eq("id", r.id)
      .eq("user_id", userId)
      .neq("review_status", "dismissed");
    kept++;
  }
  for (let i = 0; i < remove.length; i += 200) {
    const batch = remove.slice(i, i + 200);
    await supabase.from("communication_records").delete().eq("user_id", userId).in("id", batch);
    await supabase.from("notifications").delete().eq("user_id", userId).in("link_path", batch.map((id) => `/emails?focus=${id}`));
  }
  revalidatePath("/emails");
  revalidatePath("/notifications");
  return { ok: true, message: remove.length ? `Removed ${remove.length} email${remove.length === 1 ? "" : "s"} that weren't about your applications. ${kept} kept.` : "Nothing to remove." };
}
