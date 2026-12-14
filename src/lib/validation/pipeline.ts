import { z } from "zod";
import { STATUSES } from "@/lib/pipeline";
import { currencyCode, optDate, optEnum, optNumber, optText, optUrl, reqText } from "./fields";

const statusEnum = (kind: "employment" | "freelance") =>
  z.enum(STATUSES[kind].map((s) => s.value) as [string, ...string[]], { error: "Choose a status" });

/** <input type="datetime-local"> or date -> ISO, or null. */
const optDateTime = z
  .string()
  .trim()
  .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Enter a valid date")
  .transform((v) => (v ? new Date(v).toISOString() : null));

const optEmail = z
  .string()
  .trim()
  .max(254)
  .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address")
  .transform((v) => v || null);

const common = {
  title: reqText(300, "Enter a title"),
  organisation_name: optText(200),
  custom_stage: optText(60),
  application_url: optUrl,
  contact_name: optText(200),
  contact_email: optEmail,
  notes: optText(10000),
  follow_up_at: optDateTime,
  outcome: optText(2000),
};

export const employmentRecordSchema = z.object({
  ...common,
  status: statusEnum("employment"),
  applied_at: optDateTime,
  salary_expectation: optNumber(0, 100_000_000),
  salary_currency: currencyCode,
  cover_letter: optText(20000),
});

export const freelanceRecordSchema = z
  .object({
    ...common,
    status: statusEnum("freelance"),
    description: optText(20000),
    original_budget: optNumber(0, 100_000_000),
    proposed_budget: optNumber(0, 100_000_000),
    budget_currency: currencyCode,
    payment_model: optEnum(["fixed", "hourly"] as const),
    estimated_duration: optText(200),
    deliverables: z
      .string()
      .max(10000)
      .transform((v) => v.split("\n").map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean))
      .pipe(z.array(z.string().max(500)).max(50)),
    proposal_content: optText(30000),
    proposal_url: optUrl,
    proposal_submitted_at: optDateTime,
    actual_revenue: optNumber(0, 100_000_000),
  })
  .superRefine((v, ctx) => {
    if ((v.original_budget !== null || v.proposed_budget !== null || v.actual_revenue !== null) && !v.budget_currency)
      ctx.addIssue({ code: "custom", path: ["budget_currency"], message: "Choose a currency" });
  });

export const recordSchemas = { employment: employmentRecordSchema, freelance: freelanceRecordSchema } as const;

export const eventSchema = z.object({
  event_type: z.string().regex(/^[a-z_]{2,60}$/, "Choose what happened"),
  title: optText(200),
  detail: optText(5000),
  occurred_at: z
    .string()
    .trim()
    .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Enter a valid date")
    .transform((v) => (v ? new Date(v).toISOString() : new Date().toISOString())),
});

export const interviewSchema = z.object({
  at: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Enter the date and time")
    .transform((v) => new Date(v).toISOString()),
  kind: reqText(80, "What kind of interview?"),
  location: optText(300),
  notes: optText(2000),
});

export const communicationSchema = z.object({
  direction: z.enum(["inbound", "outbound"]),
  channel: z.enum(["email", "phone", "message", "meeting", "platform", "other"]),
  counterpart_name: optText(200),
  counterpart_email: optEmail,
  subject: optText(300),
  body: optText(20000),
  occurred_at: z
    .string()
    .trim()
    .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Enter a valid date")
    .transform((v) => (v ? new Date(v).toISOString() : new Date().toISOString())),
});

export const collectionSchema = z.object({
  name: reqText(100, "Name the collection"),
  description: optText(500),
});

export const savedUpdateSchema = z.object({
  collection_id: z
    .string()
    .trim()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, "Choose a collection")
    .transform((v) => v || null),
  priority: z.coerce.number().int().min(1).max(3),
  notes: optText(5000),
  follow_up_at: optDate.transform((d) => (d ? `${d}T09:00:00Z` : null)),
});

export const bulkSchema = z.object({
  ids: z.array(z.uuid()).min(1, "Select at least one").max(200),
  action: z.enum(["status", "delete"]),
  status: z.string().optional(),
});

