import { z } from "zod";
import { optText, reqText } from "./fields";

export const REMINDER_KINDS = {
  follow_up: "Follow-up",
  interview: "Interview",
  assessment: "Assessment",
  proposal_deadline: "Proposal deadline",
  client_response: "Client response",
  contract_milestone: "Contract milestone",
  opportunity_expiry: "Closing date",
  custom: "Other",
} as const;
export type ReminderKind = keyof typeof REMINDER_KINDS;

const dueAt = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Enter the date and time")
  .transform((v) => new Date(v).toISOString());

export const reminderSchema = z.object({
  title: reqText(200, "What do you want to be reminded about?"),
  due_at: dueAt,
  kind: z.enum(Object.keys(REMINDER_KINDS) as [ReminderKind, ...ReminderKind[]]).default("custom"),
  notes: optText(2000),
  application_id: z.union([z.uuid(), z.literal("")]).nullish().transform((v) => v || null),
});
export type ReminderInput = z.input<typeof reminderSchema>;

export const snoozeSchema = z.object({
  until: dueAt,
});
