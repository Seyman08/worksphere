import "server-only";
import { describeSearch, paramsFromQuery, toQueryString, toSearchArgs } from "@/lib/discovery-params";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { pushPending } from "@/server/push/send";
import { emailConfigured, sendEmail } from "@/server/reminders/email";
import { notifyTelegram } from "@/server/telegram/send";
import { alertEmail, alertKeywords, alertMessage, freshForUser, isDue, titleFits, type AlertListing } from "./logic";

type SavedSearch = {
  id: string;
  user_id: string;
  name: string;
  query: string;
  frequency: "instant" | "daily" | "weekly";
  email_enabled: boolean;
  last_checked_at: string | null;
  last_summary_at: string | null;
  created_at: string;
};

/** A day with nothing new is still worth saying, once a day (alerts on "as soon as they're found" run every hour). */
const SUMMARY_GAP_MS = 20 * 3_600_000;

/**
 * Checks every due job alert for listings discovered since it last ran, and
 * notifies the owner in the app (and by email, if they want it).
 */
export async function runJobAlerts(now = new Date()) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("saved_searches")
    .select("id, user_id, name, query, frequency, email_enabled, last_checked_at, last_summary_at, created_at")
    .neq("frequency", "off")
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .limit(1000);
  const due = ((data ?? []) as SavedSearch[]).filter((s) => isDue(s.frequency, s.last_checked_at, now));
  const canEmail = emailConfigured();
  const base = publicEnv.siteUrl.replace(/\/$/, "");
  let notified = 0;

  for (const s of due) {
    try {
      const saved = paramsFromQuery(s.query);
      // The job this alert is for. An alert saved with a name but no search
      // words ("WordPress Developer" over an empty search) is for that job, not everything.
      const keywords = alertKeywords(s.name, saved.q, describeSearch(saved));
      const params = keywords ? { ...saved, q: keywords } : saved;
      const args = { ...toSearchArgs(params), p_sort: "discovered", p_limit: 300, p_offset: 0, p_posted_within_days: null };
      const since = s.last_checked_at ?? s.created_at;
      const [{ data: rows, error }, { count: totalNew }] = await Promise.all([
        admin.rpc("search_opportunities", args),
        admin.from("opportunities").select("id", { count: "exact", head: true }).eq("status", "active").eq("is_user_submitted", false).gt("discovered_at", since),
      ]);
      if (error) throw new Error(error.message);
      // Only jobs whose title says they're this job: a listing that only
      // mentions WordPress somewhere in its text isn't a WordPress Developer role.
      let fresh = freshForUser((rows ?? []) as AlertListing[], s.user_id, since).filter((r) => !keywords || titleFits(r.title, keywords));

      if (fresh.length) {
        // Skip listings they've already saved or are tracking.
        const ids = fresh.map((r) => r.id);
        const [{ data: saved }, { data: tracked }] = await Promise.all([
          admin.from("saved_opportunities").select("opportunity_id").eq("user_id", s.user_id).in("opportunity_id", ids),
          admin.from("applications").select("opportunity_id").eq("user_id", s.user_id).in("opportunity_id", ids),
        ]);
        const known = new Set([...(saved ?? []), ...(tracked ?? [])].map((r) => r.opportunity_id as string));
        fresh = fresh.filter((r) => !known.has(r.id));
      }
      if (fresh.length) {
        // Record hits; only listings not alerted before go out.
        const { data: inserted } = await admin
          .from("saved_search_hits")
          .upsert(fresh.map((r) => ({ saved_search_id: s.id, opportunity_id: r.id })), { onConflict: "saved_search_id,opportunity_id", ignoreDuplicates: true })
          .select("opportunity_id");
        const newIds = new Set((inserted ?? []).map((r) => r.opportunity_id as string));
        fresh = fresh.filter((r) => newIds.has(r.id));
      }

      const label = keywords ? `“${keywords}”` : `“${s.name}”`;
      const link = `/discover${toQueryString(params, { sort: "discovered" })}`;
      const msg = alertMessage(label, fresh.length, totalNew ?? null, s.frequency);
      // Say "none today" once a day at most, so people know the alert is working.
      const summaryDue = !s.last_summary_at || now.getTime() - Date.parse(s.last_summary_at) >= SUMMARY_GAP_MS;
      const sayNone = !fresh.length && summaryDue && Boolean(keywords);

      if (fresh.length || sayNone) {
        await admin.from("notifications").insert({
          user_id: s.user_id,
          type: "job_alert",
          title: msg.title,
          body: [msg.intro, ...fresh.slice(0, 3).map((r) => [r.title, r.organisation_name].filter(Boolean).join(" at "))].filter(Boolean).join("\n"),
          link_path: link,
        });
        await notifyTelegram(admin, s.user_id, {
          title: msg.title,
          lines: [...(msg.intro ? [msg.intro] : []), ...fresh.slice(0, 5).map((r) => `• ${[r.title, r.organisation_name].filter(Boolean).join(" at ")}`)],
          link,
          linkText: fresh.length ? "See them in Worksphere" : "Open my search",
        });
      }
      if (fresh.length) {
        if (canEmail && s.email_enabled) {
          const [{ data: user }, { data: pref }] = await Promise.all([
            admin.from("users").select("email, full_name").eq("id", s.user_id).single(),
            admin.from("notification_preferences").select("email_enabled").eq("user_id", s.user_id).maybeSingle(),
          ]);
          if (user?.email && (pref?.email_enabled ?? true)) await sendEmail(user.email, alertEmail(user.full_name, keywords ?? s.name, fresh, base, link));
        }
        notified++;
      }
      await admin
        .from("saved_searches")
        .update({
          last_checked_at: now.toISOString(),
          last_match_count: fresh.length,
          ...(fresh.length ? { last_notified_at: now.toISOString() } : {}),
          ...(fresh.length || sayNone ? { last_summary_at: now.toISOString() } : {}),
        })
        .eq("id", s.id);
    } catch (error) {
      console.error("[alerts]", s.id, error);
    }
  }
  const push = notified ? await pushPending(admin).catch(() => null) : null;
  return { checked: due.length, notified, push };
}
