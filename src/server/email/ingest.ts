import "server-only";
import { notifyTelegram } from "@/server/telegram/send";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CLASSIFICATION_LABELS, classify, decideEmail, unwrapForwarded, type MatchTarget, type Message } from "@/lib/email-intel";

export type IncomingEmail = Message & { externalId: string | null };
type Origin = "forwarded" | "gmail" | "outlook";

const GMAIL_FORWARDING = /forwarding-noreply@google\.com$/i;

/**
 * Stores one incoming email for a user: unwraps forwards, classifies it,
 * links it (only when the sender is the record's saved contact) or suggests
 * a match for the user to confirm, and notifies them. Uses the admin client;
 * callers must already have established which user the email belongs to.
 */
export async function ingestEmail(
  admin: SupabaseClient,
  userId: string,
  email: IncomingEmail,
  opts: { origin: Origin; integrationId?: string | null; keepAll: boolean; targets?: MatchTarget[] },
): Promise<"stored" | "duplicate" | "skipped" | "gmail_confirmation"> {
  // Gmail asks the forwarding address to confirm before forwarding starts:
  // pass the confirmation straight to the user.
  if (opts.origin === "forwarded" && GMAIL_FORWARDING.test(email.fromEmail)) {
    const code = email.text.match(/Confirmation code:\s*(\d+)/i)?.[1];
    const link = email.text.match(/https:\/\/mail(?:-settings)?\.google\.com\/mail\/[^\s>]+/i)?.[0];
    await admin.from("notifications").insert({
      user_id: userId,
      type: "email:gmail_forwarding",
      title: "Confirm Gmail forwarding",
      body: [code ? `Confirmation code: ${code}` : null, link ? `Or open: ${link}` : null, "Paste the code in Gmail's forwarding settings to finish."].filter(Boolean).join("\n"),
      link_path: "/settings/email",
    });
    return "gmail_confirmation";
  }

  const msg = opts.origin === "forwarded" ? unwrapForwarded(email) : { ...email, forwarded: false };
  if (email.externalId) {
    const dup = admin.from("communication_records").select("id").eq("user_id", userId).eq("external_message_id", email.externalId);
    const { data } = await (opts.integrationId ? dup.eq("integration_id", opts.integrationId) : dup.eq("origin", "forwarded")).maybeSingle();
    if (data) return "duplicate";
  }

  const apps = opts.targets ?? (await loadMatchTargets(admin, userId));
  const decision = decideEmail(msg, apps);
  // From a connected inbox, keep only emails tied to something the user tracks.
  if (!opts.keepAll && !decision.keep) return "skipped";
  const match = decision.match;
  const { classification, reason } = classify(msg);

  const linked = match?.confidence === "high" ? match.id : null;
  const { data: row, error } = await admin
    .from("communication_records")
    .insert({
      user_id: userId,
      application_id: linked,
      suggested_application_id: match && !linked ? match.id : null,
      review_status: linked ? "confirmed" : match ? "suggested" : "unmatched",
      match_reason: match?.reason ?? null,
      direction: "inbound",
      channel: "email",
      counterpart_name: msg.fromName,
      counterpart_email: msg.fromEmail || null,
      subject: msg.subject.slice(0, 500),
      body: msg.text.slice(0, 20000),
      classification,
      classification_reason: reason,
      origin: opts.origin,
      integration_id: opts.integrationId ?? null,
      external_message_id: email.externalId,
      occurred_at: msg.date ?? new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return "duplicate";
    throw new Error(`store email: ${error.message}`);
  }

  const app = apps.find((a) => a.id === (linked ?? match?.id));
  if (linked) {
    await admin.from("application_events").insert({
      application_id: linked, user_id: userId, event_type: "email_received", origin: "email",
      title: `${CLASSIFICATION_LABELS[classification]} email from ${msg.fromName ?? msg.fromEmail}`, detail: msg.subject.slice(0, 300),
    });
  }
  if (classification !== "general" || match) {
    await admin.from("notifications").insert({
      user_id: userId,
      type: `email:${classification}`,
      title: `${CLASSIFICATION_LABELS[classification]}${app ? ` · ${app.title}` : ""}`,
      body: `From ${msg.fromName ?? msg.fromEmail}: ${msg.subject}`.slice(0, 300),
      link_path: linked ? `/${app?.kind === "freelance" ? "freelance" : "applications"}/${linked}` : `/emails?focus=${row.id}`,
    });
    // Ping their phone: an employer replied. They may not open Gmail for hours.
    if (app || classification !== "general") {
      const who = msg.fromName ?? msg.fromEmail ?? "An employer";
      const what = { interview_invite: "📅 Interview invite", offer: "🎉 Offer", assessment: "📝 Assessment", rejection: "Update", follow_up: "📩 Reply", general: "📩 Email" }[classification];
      await notifyTelegram(admin, userId, {
        title: app ? `${what}: ${who} replied about ${app.title}` : `${what} from ${who}`,
        lines: [msg.subject.slice(0, 200), "Check your email for the full message."],
        link: linked ? `/${app?.kind === "freelance" ? "freelance" : "applications"}/${linked}` : `/emails?focus=${row.id}`,
        linkText: "See it in Worksphere",
      }).catch(() => null);
    }
  }
  return "stored";
}

/** The user's tracked applications and projects that incoming emails are matched against. */
export async function loadMatchTargets(admin: SupabaseClient, userId: string): Promise<MatchTarget[]> {
  const { data } = await admin
    .from("applications")
    .select("id, kind, title, organisation_name, contact_email, status")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(500);
  return (data ?? []) as MatchTarget[];
}
