import { z } from "zod";
import { WORK_MODES } from "./onboarding";

export const accountSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name").max(200),
  primaryMode: z.enum(WORK_MODES),
});

export const notificationPrefsSchema = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  browser: z.boolean(),
  emailDigest: z.enum(["instant", "daily", "weekly", "off"]),
});

export const deleteAccountSchema = z.object({ confirmEmail: z.string().trim().toLowerCase() });

export type AccountInput = z.infer<typeof accountSchema>;
export type NotificationPrefsInput = z.infer<typeof notificationPrefsSchema>;
