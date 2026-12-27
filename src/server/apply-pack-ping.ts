import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { userHasFeature } from "@/lib/entitlements";
import { bestMatches } from "@/server/discovery";
import { eachLimit } from "@/server/ingestion/concurrency";
import { notifyTelegram, telegramConfigured } from "@/server/telegram/send";
import { packSize } from "@/server/apply-pack";

/** At most this many people per run (the run has 5 minutes). */
const MAX_PEOPLE = 400;
const TIME_MS = 240_000;

/**
 * The morning message for people with Telegram on (Pro and Premium): their
 * top new matches, linking to today's Apply Pack. Skips jobs they've already
 * tracked and jobs sent the day before, and sends nothing if there's nothing new.
 */
export async function sendMorningPacks(admin: SupabaseClient, log: (m: string) => void = console.log) {
  if (!telegramConfigured()) return { checked: 0, sent: 0, skipped: "telegram not configured" };
  const started = Date.now();
  const { data: links } = await admin
    .from("telegram_links")
    .select("user_id, last_pack_ids, last_pack_at")
    .eq("enabled", true)
    .eq("morning_pack", true)
    .order("last_pack_at", { ascending: true, nullsFirst: true })
    .limit(MAX_PEOPLE);
  let checked = 0;
  let sent = 0;
  const today = new Date().toISOString().slice(0, 10);

  await eachLimit((links ?? []) as { user_id: string; last_pack_ids: string[] | null; last_pack_at: string | null }[], 4, async (l) => {
    if (Date.now() - started > TIME_MS) return;
    // Once a day at most.
    if (l.last_pack_at && l.last_pack_at.slice(0, 10) === today) return;
    try {
      if (!(await userHasFeature(admin, l.user_id, "telegram"))) return;
      checked++;
      const [{ rows }, { data: tracked }] = await Promise.all([
        bestMatches(l.user_id, 20, admin),
        admin.from("applications").select("opportunity_id").eq("user_id", l.user_id).is("deleted_at", null).not("opportunity_id", "is", null).limit(1000),
      ]);
      const done = new Set([...(tracked ?? []).map((t) => t.opportunity_id as string), ...(l.last_pack_ids ?? [])]);
      // Pro and Premium only get here; Premium's pack is bigger (it has the inbox feature).
      const size = packSize({ ai_cv: true, email_integrations: await userHasFeature(admin, l.user_id, "email_integrations") });
      const fresh = rows.filter((r) => !done.has(r.id)).slice(0, size);
      if (!fresh.length) return;
      const lines = fresh.slice(0, 5).map((r) => `• ${r.title}${r.organisation_name ? ` at ${r.organisation_name}` : ""}${r.match.score ? ` (${r.match.score}% match)` : ""}`);
      const ok = await notifyTelegram(admin, l.user_id, {
        title: `☀️ Your Apply Pack is ready: ${fresh.length} job${fresh.length === 1 ? "" : "s"} picked for you today`,
        lines: [...lines, ...(fresh.length > 5 ? [`…and ${fresh.length - 5} more`] : [])],
        link: "/apply-pack",
        linkText: "Open my Apply Pack",
      });
      await admin.from("telegram_links").update({ last_pack_at: new Date().toISOString(), last_pack_ids: fresh.map((r) => r.id) }).eq("user_id", l.user_id);
      if (ok) sent++;
    } catch (e) {
      log(`[morning-pack] ${l.user_id}: ${(e as Error).message}`);
    }
  });
  return { checked, sent };
}
