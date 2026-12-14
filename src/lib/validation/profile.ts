import { z } from "zod";
import {
  currencyCode,
  list,
  optDate,
  optEnum,
  optNumber,
  optText,
  optUrl,
  reqDate,
  reqText,
  triBool,
} from "./fields";

// Keys match database column names, so validated output can be saved as-is.

export const EMPLOYMENT_STATUSES = ["employed", "unemployed", "self_employed", "student", "freelancing", "other"] as const;
export const CAREER_LEVELS = ["entry", "junior", "mid", "senior", "lead", "principal", "executive"] as const;
export const EMPLOYMENT_TYPES = ["full_time", "part_time", "temporary", "internship", "apprenticeship", "other"] as const;
export const ARRANGEMENTS = ["remote", "hybrid", "on_site"] as const;
export const PAY_PERIODS = ["hour", "day", "week", "month", "year"] as const;
export const SKILL_CATEGORIES = ["technical", "soft", "industry", "language", "tool"] as const;
export const LINK_TYPES = ["website", "github", "behance", "dribbble", "other"] as const;

export const personalSchema = z.object({
  headline: optText(200),
  phone: z
    .string()
    .trim()
    .max(40)
    .refine((v) => v === "" || /^[+()\d\s.-]{6,}$/.test(v), "Enter a valid phone number")
    .transform((v) => v || null),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^[A-Z]{2}$/.test(v), "Choose a country")
    .transform((v) => v || null),
  city: optText(100),
  location_text: optText(200),
  time_zone: z
    .string()
    .trim()
    .max(64)
    .refine((v) => v === "" || /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(v), "Choose a time zone")
    .transform((v) => v || null),
  summary: optText(5000),
});

export const professionalSchema = z
  .object({
    employment_status: optEnum(EMPLOYMENT_STATUSES),
    preferred_titles: list(10),
    industries: list(10),
    career_level: optEnum(CAREER_LEVELS),
    years_experience: optNumber(0, 70),
    preferred_employment_types: z.array(z.enum(EMPLOYMENT_TYPES)).max(EMPLOYMENT_TYPES.length),
    preferred_arrangements: z.array(z.enum(ARRANGEMENTS)).max(3),
    desired_locations: list(15),
    salary_min: optNumber(0, 100_000_000),
    salary_max: optNumber(0, 100_000_000),
    salary_currency: currencyCode,
    salary_period: optEnum(PAY_PERIODS),
    hourly_rate_min: optNumber(0, 100_000),
    availability: optText(200),
    available_from: optDate,
    notice_period: optText(100),
    willing_to_relocate: triBool,
    work_authorisation: optText(300),
    needs_sponsorship: triBool,
  })
  .superRefine((v, ctx) => {
    if (v.salary_min !== null && v.salary_max !== null && v.salary_min > v.salary_max)
      ctx.addIssue({ code: "custom", path: ["salary_max"], message: "Maximum must be at least the minimum" });
    if ((v.salary_min !== null || v.salary_max !== null) && !v.salary_currency)
      ctx.addIssue({ code: "custom", path: ["salary_currency"], message: "Choose a currency for your salary" });
  });

export const experienceSchema = z
  .object({
    organisation: reqText(200, "Enter the organisation"),
    job_title: reqText(200, "Enter your job title"),
    employment_type: optEnum(EMPLOYMENT_TYPES),
    is_freelance: z.boolean(),
    location_text: optText(200),
    start_date: reqDate("Enter a start date"),
    end_date: optDate,
    is_current: z.boolean(),
    responsibilities: optText(5000),
    achievements: z
      .string()
      .max(10000)
      .transform((v) =>
        v
          .split("\n")
          .map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.string().max(500)).max(20, "Add up to 20 achievements")),
    skills_used: list(30),
  })
  .superRefine((v, ctx) => {
    if (v.is_current && v.end_date) ctx.addIssue({ code: "custom", path: ["end_date"], message: "Leave this blank for a current role" });
    if (!v.is_current && !v.end_date) ctx.addIssue({ code: "custom", path: ["end_date"], message: "Enter an end date, or tick 'I currently work here'" });
    if (v.end_date && v.end_date < v.start_date) ctx.addIssue({ code: "custom", path: ["end_date"], message: "End date must be after the start date" });
  });

export const educationSchema = z
  .object({
    institution: reqText(200, "Enter the institution"),
    qualification: reqText(200, "Enter the qualification"),
    field_of_study: optText(200),
    start_date: optDate,
    completion_date: optDate,
    is_current: z.boolean(),
    grade: optText(100),
    coursework: list(20),
  })
  .superRefine((v, ctx) => {
    if (v.start_date && v.completion_date && v.completion_date < v.start_date)
      ctx.addIssue({ code: "custom", path: ["completion_date"], message: "Completion must be after the start date" });
  });

export const certificationSchema = z
  .object({
    name: reqText(200, "Enter the certification name"),
    issuer: optText(200),
    issue_date: optDate,
    expiry_date: optDate,
    credential_id: optText(200),
    credential_url: optUrl,
  })
  .superRefine((v, ctx) => {
    if (v.issue_date && v.expiry_date && v.expiry_date < v.issue_date)
      ctx.addIssue({ code: "custom", path: ["expiry_date"], message: "Expiry must be after the issue date" });
  });

export const portfolioSchema = z.object({
  title: reqText(200, "Enter a project title"),
  description: optText(3000),
  role: optText(200),
  technologies: list(30),
  project_url: optUrl,
  repository_url: optUrl,
  link_type: optEnum(LINK_TYPES),
});

export const skillSchema = z.object({
  name: reqText(80, "Enter a skill"),
  category: z.enum(SKILL_CATEGORIES),
  proficiency: optNumber(1, 5),
  years_experience: optNumber(0, 60),
});

export const skillUpdateSchema = skillSchema.pick({ proficiency: true, years_experience: true });

const uuidList = z.array(z.uuid()).max(200);

export const variantSchema = z.object({
  name: reqText(80, "Give this version a name"),
  target_role: optText(200),
  headline_override: optText(200),
  summary_override: optText(5000),
  included_experience_ids: uuidList,
  included_skill_ids: uuidList,
  included_education_ids: uuidList,
  included_portfolio_ids: uuidList,
  is_default: z.boolean(),
});

/** Lower-case, trimmed, single-spaced: "  React.JS " -> "react.js". */
export function normaliseSkillName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export const RECORD_SCHEMAS = {
  experience: { table: "work_experiences", schema: experienceSchema },
  education: { table: "educations", schema: educationSchema },
  certification: { table: "certifications", schema: certificationSchema },
  portfolio: { table: "portfolio_items", schema: portfolioSchema },
} as const;

export type RecordKind = keyof typeof RECORD_SCHEMAS;
export const RECORD_KINDS = Object.keys(RECORD_SCHEMAS) as RecordKind[];
