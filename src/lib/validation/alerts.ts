import { z } from "zod";

export const ALERT_FREQUENCIES = {
  instant: "As soon as they're found",
  daily: "Once a day",
  weekly: "Once a week (Mondays)",
  off: "Paused",
} as const;
export type AlertFrequency = keyof typeof ALERT_FREQUENCIES;

const frequency = z.enum(Object.keys(ALERT_FREQUENCIES) as [AlertFrequency, ...AlertFrequency[]]);

export const savedSearchSchema = z.object({
  name: z.string().trim().min(1, "Give the alert a name").max(120),
  query: z.string().max(2000).transform((q) => q.replace(/^\?/, "").replace(/(^|&)page=\d+/g, "").replace(/^&/, "")),
  frequency: frequency.default("daily"),
  email_enabled: z.boolean().default(true),
});

export const savedSearchUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  frequency: frequency.optional(),
  email_enabled: z.boolean().optional(),
});
