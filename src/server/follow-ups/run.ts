import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { needsNudge } from "@/lib/follow-up";
import { notifyTelegram } from "@/server/telegram/send";

/** Daily: reminds people to follow up on applications and proposals with no reply after 7 (and 14) days. */
export async function runFollowUpNudges(admin: SupabaseClient, now = new Date()) {
  const from = new Date(now.getTime() - 31 * 86_400_000).toISOString();
  const to = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const { data } = await admin
    .from("applications")
    .select("id, user_id, kind, status, title, organisation_name, applied_at, proposal_submitted_at, followup_nudged_at")
    .is("deleted_at", null)
    .in("status", ["applied", "proposal_submitted"])
    .or(`and(applied_at.gte.${from},applied_at.lte.${to}),and(proposal_submitted_at.gte.${from},proposal_submitted_at.lte.${to})`)
    .limit(5000);
  let nudged = 0;
  for (const a of data ?? []) {
    if (!needsNudge(a as Parameters<typeof needsNudge>[0], now.getTime())) continue;
    const base = a.kind === "freelance" ? "/freelance" : "/applications";
    const link = `${base}/${a.id}#follow-up`;
    const title = a.kind === "freelance" ? `No reply yet on your proposal for ${a.title as string}?` : `Heard back from ${(a.organisation_name as string) || "them"} yet?`;
    const body = a.kind === "freelance" ? "A short follow-up often gets a reply. We've written one you can send." : `You applied for ${a.title as string} a while ago. A polite follow-up often gets a reply, and we've written one for you.`;
    await admin.from("notifications").insert({ user_id: a.user_id, type: "reminder", title, body, link_path: link });
    await notifyTelegram(admin, a.user_id as string, { title, lines: [body], link, linkText: "See the follow-up message" });
    await admin.from("applications").update({ followup_nudged_at: now.toISOString() }).eq("id", a.id);
    nudged++;
  }
  return { checked: data?.length ?? 0, nudged };
}
