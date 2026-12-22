export type Limits = Partial<
  Record<"saved_opportunities" | "active_applications" | "document_storage_mb" | "profile_variants" | "ai_generations_monthly" | "job_alerts", number>
>;
export type Features = Partial<Record<string, boolean>>;

/** True when one more item would stay within the limit. A missing limit means "not allowed". */
export function withinLimit(limits: Limits, key: keyof Limits, currentCount: number): boolean {
  const limit = limits[key];
  return typeof limit === "number" && currentCount < limit;
}

/** AI uses a month for everyone while payments are off. Default 20. */
export function freeModeAiAllowance(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.FREE_AI_MONTHLY);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), 1000) : 20;
}
