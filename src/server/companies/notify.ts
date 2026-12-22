import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notifyTelegram } from "@/server/telegram/send";

/** After new jobs come in: tells people about new open jobs at companies they follow. */
export async function notifyCompanyFollowers(admin: SupabaseClient) {
  const { data: follows } = await admin.from("company_follows").select("user_id, company_key, company_name, last_notified_at").limit(5000);
  let notified = 0;
  const jobsByKey = new Map<string, { id: string; title: string; discovered_at: string }[]>();
  for (const f of follows ?? []) {
    const key = f.company_key as string;
    if (!jobsByKey.has(key)) {
      const { data } = await admin.rpc("company_jobs", { p_key: key, p_limit: 30 });
      jobsByKey.set(key, (data ?? []) as { id: string; title: string; discovered_at: string }[]);
    }
    const since = new Date(f.last_notified_at as string).getTime();
    const fresh = jobsByKey.get(key)!.filter((j) => new Date(j.discovered_at).getTime() > since);
    if (!fresh.length) continue;
    const link = `/companies/${encodeURIComponent(f.company_name as string)}`;
    const title = `${fresh.length} new job${fresh.length === 1 ? "" : "s"} at ${f.company_name as string}`;
    await admin.from("notifications").insert({
      user_id: f.user_id,
      type: "job_alert",
      title,
      body: fresh.slice(0, 3).map((j) => j.title).join("\n"),
      link_path: link,
    });
    await notifyTelegram(admin, f.user_id as string, { title, lines: fresh.slice(0, 5).map((j) => `• ${j.title}`), link, linkText: "See the jobs" });
    await admin.from("company_follows").update({ last_notified_at: new Date().toISOString() }).eq("user_id", f.user_id).eq("company_key", key);
    notified++;
  }
  return { followers: follows?.length ?? 0, notified };
}
