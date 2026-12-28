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
/** When nothing ticks every box, say so at most this often. */
const NUDGE_EVERY_MS = 7 * 86_400_000;

type Link = { user_id: string; last_pack_ids: string[] | null; last_pack_at: string | null; last_nudge_at: string | null };

/** What happened for one person. */
export type PackOutcome = "sent" | "nudged" | "nothing_new" | "not_sent" | "no_plan" | "already_today";

/**
 * One person's morning message. With `test`, it always sends something (the
 * pack, or an honest "nothing ticked every box") and doesn't use up the day's
 * message or change what's been sent.
 */
export async function morningPackFor(admin: SupabaseClient, l: Link, opts: { test?: boolean } = {}): Promise<PackOutcome> {
  const today = new Date().toISOString().slice(0, 10);
  if (!opts.test && l.last_pack_at && l.last_pack_at.slice(0, 10) === today) return "already_today";
  if (!(await userHasFeature(admin, l.user_id, "telegram"))) return "no_plan";

  const [{ rows, skillGaps }, { data: tracked }] = await Promise.all([
    bestMatches(l.user_id, 20, admin),
    admin.from("applications").select("opportunity_id").eq("user_id", l.user_id).is("deleted_at", null).not("opportunity_id", "is", null).limit(1000),
  ]);
  const done = new Set([...(tracked ?? []).map((t) => t.opportunity_id as string), ...(opts.test ? [] : (l.last_pack_ids ?? []))]);
  // Pro and Premium only get here; Premium's pack is bigger (it has the inbox feature).
  const size = packSize({ ai_cv: true, email_integrations: await userHasFeature(admin, l.user_id, "email_integrations") });
  const fresh = rows.filter((r) => !done.has(r.id)).slice(0, size);

  if (fresh.length) {
    const best = fresh.filter((r) => r.best).length;
    const lines = fresh.slice(0, 5).map((r) => `• ${r.title}${r.organisation_name ? ` at ${r.organisation_name}` : ""}${r.match.score ? ` (${r.match.score}% match${r.best ? "" : ", close"})` : ""}`);
    const ok = await notifyTelegram(admin, l.user_id, {
      title: `${opts.test ? "Test: " : ""}☀️ Your Apply Pack is ready: ${fresh.length} job${fresh.length === 1 ? "" : "s"} picked for you today`,
      lines: [
        ...(best ? [] : ["None ticked every box today, so these are your closest matches."]),
        ...lines,
        ...(fresh.length > 5 ? [`…and ${fresh.length - 5} more`] : []),
      ],
      link: "/apply-pack",
      linkText: "Open my Apply Pack",
    });
    if (!opts.test) await admin.from("telegram_links").update({ last_pack_at: new Date().toISOString(), last_pack_ids: fresh.map((r) => r.id) }).eq("user_id", l.user_id);
    return ok ? "sent" : "not_sent";
  }

  // Nothing to send. Once a week, say so and how to get more matches, rather than going quiet.
  const nudgedRecently = l.last_nudge_at && Date.now() - new Date(l.last_nudge_at).getTime() < NUDGE_EVERY_MS;
  if (!opts.test && nudgedRecently) return "nothing_new";
  const ok = await notifyTelegram(admin, l.user_id, {
    title: `${opts.test ? "Test: " : ""}No new job ticked every box for you today`,
    lines: [
      "A best match needs at least 80% of the job's skills, your role, your way of working and your location.",
      ...(skillGaps.length
        ? [`Jobs for your role keep asking for: ${skillGaps.join(", ")}. If you have any of these, add them to your profile and you'll get more matches.`]
        : ["Adding every skill you really have to your profile gets you more matches."]),
      "We check for new jobs every day.",
    ],
    link: "/profile",
    linkText: "Update my skills",
  });
  if (!opts.test && ok) await admin.from("telegram_links").update({ last_nudge_at: new Date().toISOString() }).eq("user_id", l.user_id);
  return ok ? "nudged" : "not_sent";
}

/**
 * The morning message for people with Telegram on (Pro and Premium): their
 * top new matches, linking to today's Apply Pack. Skips jobs they've already
 * tracked and jobs sent before. When nothing ticks every box, a short note
 * says so, at most once a week.
 */
export async function sendMorningPacks(admin: SupabaseClient, log: (m: string) => void = console.log) {
  if (!telegramConfigured()) return { checked: 0, sent: 0, skipped: "telegram not configured" };
  const started = Date.now();
  const { data: links } = await admin
    .from("telegram_links")
    .select("user_id, last_pack_ids, last_pack_at, last_nudge_at")
    .eq("enabled", true)
    .eq("morning_pack", true)
    .order("last_pack_at", { ascending: true, nullsFirst: true })
    .limit(MAX_PEOPLE);
  const tally: Record<PackOutcome | "failed", number> = { sent: 0, nudged: 0, nothing_new: 0, not_sent: 0, no_plan: 0, already_today: 0, failed: 0 };

  await eachLimit((links ?? []) as Link[], 4, async (l) => {
    if (Date.now() - started > TIME_MS) return;
    try {
      tally[await morningPackFor(admin, l)]++;
    } catch (e) {
      tally.failed++;
      log(`[morning-pack] ${l.user_id}: ${(e as Error).message}`);
    }
  });
  return { people: (links ?? []).length, ...tally };
}
