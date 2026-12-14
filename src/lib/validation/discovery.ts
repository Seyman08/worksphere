import { z } from "zod";
import { currencyCode, optDate, optEnum, optNumber, optText, optUrl, reqText } from "./fields";

export const REPORT_REASONS = {
  scam: "Looks like a scam",
  upfront_fee: "Asks for money or fees to apply",
  misleading: "Misleading pay or details",
  expired: "Already filled or closed",
  duplicate: "Duplicate listing",
  inappropriate: "Inappropriate content",
  other: "Something else",
} as const;

export const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS, ...(keyof typeof REPORT_REASONS)[]], { error: "Choose a reason" }),
  details: optText(2000),
});

export const SUBMIT_CATEGORIES = ["employment", "freelance", "contract", "internship", "graduate_programme", "temporary", "gig", "consulting"] as const;

export const submitOpportunitySchema = z
  .object({
    title: reqText(300, "Enter a title"),
    organisation_name: optText(200),
    category: z.enum(SUBMIT_CATEGORIES, { error: "Choose a type" }),
    url: optUrl,
    arrangement: z
      .union([z.literal(""), z.enum(["remote", "hybrid", "on_site", "unspecified"])])
      .transform((v) => v || "unspecified"),
    country: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === "" || /^[A-Z]{2}$/.test(v), "Choose a country")
      .transform((v) => v || null),
    location_text: optText(200),
    description: optText(20000),
    deadline: optDate.transform((d) => (d ? `${d}T23:59:59Z` : null)),
    pay_min: optNumber(0, 100_000_000),
    pay_max: optNumber(0, 100_000_000),
    currency: currencyCode,
    pay_period: optEnum(["hour", "day", "week", "month", "year", "project"] as const),
  })
  .superRefine((v, ctx) => {
    if (v.pay_min !== null && v.pay_max !== null && v.pay_min > v.pay_max)
      ctx.addIssue({ code: "custom", path: ["pay_max"], message: "Maximum must be at least the minimum" });
    if ((v.pay_min !== null || v.pay_max !== null) && !v.currency)
      ctx.addIssue({ code: "custom", path: ["currency"], message: "Choose a currency" });
  });
