/**
 * Hiring on Worksphere: labels, form rules, prices and error messages shared
 * by the employer pages, the apply form and the server actions.
 */
import { z } from "zod";

export const POST_STATUS = {
  draft: { label: "Draft", tone: "muted" },
  pending_review: { label: "Waiting for review", tone: "warning" },
  approved: { label: "Approved: pay to publish", tone: "brand" },
  live: { label: "Live", tone: "success" },
  closed: { label: "Closed", tone: "muted" },
  expired: { label: "Expired", tone: "muted" },
  rejected: { label: "Changes needed", tone: "danger" },
} as const;
export type PostStatus = keyof typeof POST_STATUS;

export const STAGES = {
  new: "New",
  shortlisted: "Shortlisted",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Not selected",
} as const;
export type Stage = keyof typeof STAGES;
export const STAGE_KEYS = Object.keys(STAGES) as Stage[];

/** What the applicant is told for each stage (employer-facing wording differs). */
export const STAGE_FOR_APPLICANT: Record<Stage, string> = {
  new: "Sent",
  shortlisted: "Shortlisted",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Not selected",
};

export const POST_CATEGORIES = {
  employment: "Job",
  freelance: "Freelance project",
  contract: "Contract",
  internship: "Internship",
  graduate_programme: "Graduate programme",
  temporary: "Temporary",
  gig: "Gig",
  consulting: "Consulting",
} as const;
export const FREELANCE_LIKE = ["freelance", "gig", "consulting"];

/** Price to publish a post for 30 days. Change with JOB_POST_PRICE_PENCE (e.g. 2900 = £29). */
export function postPrice(env: Record<string, string | undefined> = process.env) {
  const pence = Number.parseInt(env.JOB_POST_PRICE_PENCE ?? "", 10);
  const amount = Number.isFinite(pence) && pence >= 100 ? pence : 2900;
  return { amount, currency: "gbp", label: `£${(amount / 100).toFixed(amount % 100 ? 2 : 0)}`, days: 30 };
}

export function paymentsConfigured(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.STRIPE_SECRET_KEY?.trim() && env.STRIPE_WEBHOOK_SECRET?.trim());
}

const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish()
    .transform((v) => v ?? null);
const optNumber = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[,\s]/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 9_999_999) {
      ctx.addIssue({ code: "custom", message: "Enter a number" });
      return z.NEVER;
    }
    return n;
  });

export const questionSchema = z.object({
  prompt: text(300).min(3, "Write the question"),
  kind: z.enum(["text", "yes_no"]).default("text"),
  required: z.boolean().default(true),
});

export const postSchema = z
  .object({
    title: text(200).min(3, "Enter a title"),
    category: z.enum(Object.keys(POST_CATEGORIES) as [keyof typeof POST_CATEGORIES, ...(keyof typeof POST_CATEGORIES)[]]),
    company_name: text(200).min(1, "Enter the company or your name"),
    company_website: optText(300).refine((v) => v === null || /^https:\/\/[^\s]+\.[^\s]+$/i.test(v), "Use a full https:// address"),
    description: text(20000).min(50, "Describe the role in at least 50 characters"),
    arrangement: z.enum(["remote", "hybrid", "on_site", "unspecified"]).default("unspecified"),
    country: optText(2).refine((v) => v === null || /^[A-Z]{2}$/.test(v), "Choose a country"),
    location_text: optText(200),
    pay_min: optNumber,
    pay_max: optNumber,
    pay_currency: optText(3).refine((v) => v === null || /^[A-Z]{3}$/.test(v), "Choose a currency"),
    pay_period: z.enum(["hour", "day", "week", "month", "year", "project"]).nullish().or(z.literal("")).transform((v) => v || null),
    deadline: optText(10).refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Choose a date"),
    cover_letter: z.enum(["off", "optional", "required"]).default("optional"),
    accepts_proposals: z.boolean().default(false),
    questions: z.array(questionSchema).max(10, "Up to 10 questions").default([]),
  })
  .superRefine((v, ctx) => {
    if (v.pay_min !== null && v.pay_max !== null && v.pay_min > v.pay_max) ctx.addIssue({ code: "custom", path: ["pay_max"], message: "Must be at least the 'from' amount" });
    if ((v.pay_min !== null || v.pay_max !== null) && !v.pay_currency) ctx.addIssue({ code: "custom", path: ["pay_currency"], message: "Choose a currency" });
    if ((v.pay_min !== null || v.pay_max !== null) && !v.pay_period) ctx.addIssue({ code: "custom", path: ["pay_period"], message: "Choose per hour, year…" });
  });
export type PostInput = z.input<typeof postSchema>;
export type PostValues = z.output<typeof postSchema>;

export const applySchema = z.object({
  post_id: z.uuid(),
  cv_version_id: z.uuid().nullish().or(z.literal("")).transform((v) => v || null),
  cover_letter: optText(10000),
  answers: z.array(z.object({ question_id: z.uuid(), answer: text(3000) })).max(20).default([]),
  proposal_amount: optNumber,
  proposal_currency: optText(3),
  proposal_days: optNumber.refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 3650), "Enter whole days"),
  proposal_text: optText(10000),
});
export type ApplyInput = z.input<typeof applySchema>;

export const messageSchema = text(5000).min(1, "Write a message");
export const noteSchema = text(5000).min(1, "Write a note");

/** Turns the database's short error codes into something people can act on. */
const DB_ERRORS: Record<string, string> = {
  not_found: "We couldn't find that. It may have been removed.",
  wrong_status: "This post can't do that right now. Refresh the page.",
  description_too_short: "Describe the role in at least 50 characters before submitting.",
  note_required: "Say what needs to change so the employer can fix it.",
  not_allowed: "You don't have permission to do that.",
  not_open: "This post isn't taking applications any more.",
  own_post: "You can't apply to your own post.",
  already_applied: "You've already applied to this.",
  cv_not_found: "Choose one of your own CVs.",
  cover_letter_required: "This employer asks for a cover letter.",
  proposal_required: "Add your price for this project.",
  answer_required: "Answer all the required questions.",
  withdrawn: "The applicant has withdrawn, so their stage can't change.",
  bad_stage: "Choose a stage.",
  bad_rating: "Choose 1 to 5 stars.",
  not_signed_in: "Your session has expired. Please sign in again.",
};
export function hiringError(message: string | undefined | null): string {
  // Longest first, so "cv_not_found" isn't read as "not_found".
  const key = Object.keys(DB_ERRORS)
    .sort((a, b) => b.length - a.length)
    .find((k) => message?.includes(k));
  return key ? DB_ERRORS[key]! : "Something went wrong. Please try again.";
}

/** The post form's values (strings, as typed) and a blank post. */
type FormQuestion = { prompt: string; kind: "text" | "yes_no"; required: boolean };
export type PostFormValues = {
  title: string;
  category: string;
  company_name: string;
  company_website: string;
  description: string;
  arrangement: string;
  country: string;
  location_text: string;
  pay_min: string;
  pay_max: string;
  pay_currency: string;
  pay_period: string;
  deadline: string;
  cover_letter: "off" | "optional" | "required";
  accepts_proposals: boolean;
  questions: FormQuestion[];
};

export const EMPTY_POST: PostFormValues = {
  title: "", category: "employment", company_name: "", company_website: "", description: "", arrangement: "remote",
  country: "", location_text: "", pay_min: "", pay_max: "", pay_currency: "GBP", pay_period: "year", deadline: "",
  cover_letter: "optional", accepts_proposals: false, questions: [],
};
