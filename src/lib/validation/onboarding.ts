import { z } from "zod";

export const WORK_MODES = ["employment", "freelance", "contract", "multiple"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const WORK_MODE_LABELS: Record<WorkMode, { title: string; description: string }> = {
  employment: { title: "Looking for a job", description: "Full-time, part-time, internships and graduate roles." },
  freelance: { title: "Freelancing", description: "Client projects, gigs and short-term work." },
  contract: { title: "Contracts", description: "Fixed-term, day-rate and consulting engagements." },
  multiple: { title: "Open to all of these", description: "Show me every kind of work." },
};

export const ARRANGEMENTS = ["remote", "hybrid", "on_site"] as const;

export const onboardingSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name").max(200),
  primaryMode: z.enum(WORK_MODES, { error: "Choose what you're looking for" }),
  headline: z.string().trim().max(200).optional().or(z.literal("")),
  preferredTitles: z
    .string()
    .trim()
    .max(500)
    .transform((s) =>
      s
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 10),
    ),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Choose a country")
    .optional()
    .or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  arrangements: z.array(z.enum(ARRANGEMENTS)).max(3),
});

export type OnboardingFormValues = z.input<typeof onboardingSchema>;
export type OnboardingInput = z.output<typeof onboardingSchema>;
