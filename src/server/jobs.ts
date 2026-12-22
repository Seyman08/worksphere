import "server-only";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Records a scheduled job run in background_job_logs (visible in Admin → Logs).
 * Logging failures never stop the job itself.
 */
export async function withJobLog<T>(jobName: string, fn: () => Promise<T>): Promise<T> {
  let admin: ReturnType<typeof createAdminClient> | null = null;
  let id: string | null = null;
  try {
    admin = createAdminClient();
    const { data } = await admin
      .from("background_job_logs")
      .insert({ queue: "cron", job_name: jobName, status: "running", attempts: 1, started_at: new Date().toISOString() })
      .select("id")
      .single();
    id = (data?.id as string) ?? null;
  } catch {
    /* logging is best effort */
  }
  try {
    const result = await fn();
    if (admin && id) await admin.from("background_job_logs").update({ status: "succeeded", result: JSON.parse(JSON.stringify(result ?? null)), finished_at: new Date().toISOString() }).eq("id", id);
    return result;
  } catch (error) {
    // A scheduled job failing is worth an alert.
    Sentry.captureException(error, { tags: { job: jobName } });
    if (admin && id) await admin.from("background_job_logs").update({ status: "failed", error_message: String((error as Error).message).slice(0, 1000), finished_at: new Date().toISOString() }).eq("id", id);
    throw error;
  }
}
