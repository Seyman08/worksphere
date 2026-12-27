"use server";

import { TOO_FAST, allow } from "@/server/rate-limit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { scrubContact } from "@/lib/trust";

const EXPIRED = "Your session has ended. Sign in again.";

async function me() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, id: (data?.claims?.sub as string | undefined) ?? null };
}

// ---------------------------------------------------------------------------
// Salaries
// ---------------------------------------------------------------------------
const salarySchema = z.object({
  role_title: z.string().trim().min(2, "Add your job title.").max(120),
  organisation_name: z.string().trim().max(160).optional().transform((v) => v || null),
  city: z.string().trim().max(80).optional().transform((v) => v || null),
  country: z.string().trim().regex(/^[A-Za-z]{2}$/, "Choose a country.").transform((v) => v.toUpperCase()),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Choose a currency.").transform((v) => v.toUpperCase()),
  amount: z.coerce.number().positive("Enter what you earn.").max(1e11),
  period: z.enum(["month", "year"]),
  years_experience: z.union([z.literal(""), z.coerce.number().int().min(0).max(60)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  employment_type: z.enum(["full_time", "part_time", "contract", "internship", "freelance"]).optional(),
});

/** Shares what you earn, anonymously. Nobody sees your figure; it only counts once 3+ people in the role shared. */
export async function shareSalary(_: unknown, form: FormData): Promise<ActionResult> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  if (!(await allow("share", id))) return fail(TOO_FAST);
  const p = salarySchema.safeParse(Object.fromEntries(form));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  const v = p.data;
  const monthly = v.period === "year" ? v.amount / 12 : v.amount;
  const { error } = await supabase.from("salary_reports").insert({
    user_id: id,
    role_title: v.role_title,
    organisation_name: v.organisation_name,
    city: v.city,
    country: v.country,
    currency: v.currency,
    monthly_amount: Math.round(monthly * 100) / 100,
    years_experience: v.years_experience,
    employment_type: v.employment_type ?? null,
  });
  if (error) return fail("We couldn't save that. Please try again.");
  revalidatePath("/salaries");
  return { ok: true, message: "Thanks. Your figure is private and helps everyone in this role once a few people have shared." };
}

export async function deleteSalary(reportId: string): Promise<ActionResult> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  if (!z.string().uuid().safeParse(reportId).success) return fail("That entry no longer exists.");
  await supabase.from("salary_reports").delete().eq("id", reportId).eq("user_id", id);
  revalidatePath("/salaries");
  return { ok: true, message: "Removed." };
}

// ---------------------------------------------------------------------------
// Interview questions
// ---------------------------------------------------------------------------
const questionsSchema = z.object({
  organisation_name: z.string().trim().min(2).max(160),
  role_title: z.string().trim().min(2).max(160),
  stage: z.enum(["phone_screen", "first_interview", "technical", "final", "assessment", "other"]).optional(),
  application_id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  questions: z.string().max(4000),
});

/** Shares the questions you were asked (no name attached). One question per line. */
export async function shareInterviewQuestions(_: unknown, form: FormData): Promise<ActionResult> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  if (!(await allow("share", id))) return fail(TOO_FAST);
  const p = questionsSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return fail("Add the company, the role and at least one question.");
  const questions = p.data.questions
    .split(/\n+/)
    .map((q) => scrubContact(q.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")).slice(0, 300))
    .filter((q) => q.length >= 8)
    .slice(0, 12);
  if (!questions.length) return fail("Add at least one question, one per line.");
  const { error } = await supabase.from("interview_reports").insert({
    user_id: id,
    application_id: p.data.application_id ?? null,
    organisation_name: p.data.organisation_name,
    role_title: p.data.role_title,
    stage: p.data.stage ?? null,
    questions,
  });
  if (error) return fail("We couldn't save that. Please try again.");
  return { ok: true, message: `Thanks. ${questions.length === 1 ? "Your question" : `Your ${questions.length} questions`} will help the next person prepare.` };
}

// ---------------------------------------------------------------------------
// Referrals
// ---------------------------------------------------------------------------
const companySchema = z.string().trim().min(2, "Add the company name.").max(160);

/** Offers to refer people at a company (only a count is shown to others until you accept a request). */
export async function offerReferrals(_: unknown, form: FormData): Promise<ActionResult> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  if (!(await allow("share", id))) return fail(TOO_FAST);
  const name = companySchema.safeParse(form.get("organisation_name"));
  if (!name.success) return fail(name.error.issues[0]?.message ?? "Add the company name.");
  const note = String(form.get("note") ?? "").trim().slice(0, 300) || null;
  const { error } = await supabase.from("referral_offers").upsert({ user_id: id, organisation_name: name.data, note }, { onConflict: "user_id,company_key", ignoreDuplicates: false });
  if (error) return fail(error.code === "23505" ? "You already offer referrals there." : "We couldn't save that. Please try again.");
  revalidatePath("/referrals");
  return { ok: true, message: `You'll get a notification when someone asks for a referral at ${name.data}.` };
}

export async function stopOffering(offerId: string): Promise<ActionResult> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  if (!z.string().uuid().safeParse(offerId).success) return fail("That entry no longer exists.");
  await supabase.from("referral_offers").delete().eq("id", offerId).eq("user_id", id);
  revalidatePath("/referrals");
  return { ok: true, message: "Stopped." };
}

const requestSchema = z.object({
  organisation_name: companySchema,
  opportunity_id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  job_title: z.string().trim().max(300).optional(),
  message: z.string().trim().min(10, "Write a short message (at least a sentence).").max(1200),
});

const REFERRAL_ERRORS: Record<string, string> = {
  "already asked": "You've already asked someone at this company. Wait for their answer first.",
  "daily limit": "You've asked for 5 referrals today. Try again tomorrow.",
  "no referrers": "Nobody offers referrals there yet.",
  "message too short": "Write a short message (at least a sentence).",
};

export async function requestReferral(_: unknown, form: FormData): Promise<ActionResult<{ sent: number }>> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  const p = requestSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  const { data, error } = await supabase.rpc("request_referral", {
    p_organisation: p.data.organisation_name,
    p_opportunity: p.data.opportunity_id ?? null,
    p_job_title: p.data.job_title ?? null,
    p_message: scrubContact(p.data.message),
  });
  if (error) {
    const known = Object.keys(REFERRAL_ERRORS).find((k) => error.message.includes(k));
    return fail(known ? REFERRAL_ERRORS[known]! : "We couldn't send that. Please try again.");
  }
  revalidatePath("/referrals");
  const sent = Number(data ?? 0);
  return { ok: true, data: { sent }, message: `Sent to ${sent} member${sent === 1 ? "" : "s"} at ${p.data.organisation_name}. You'll get a notification when they answer.` };
}

export async function answerReferral(requestId: string, accept: boolean): Promise<ActionResult> {
  const { supabase, id } = await me();
  if (!id) return fail(EXPIRED);
  if (!z.string().uuid().safeParse(requestId).success) return fail("That request no longer exists.");
  const { error } = await supabase.rpc("answer_referral", { p_request: requestId, p_accept: accept });
  if (error) return fail("That request no longer exists.");
  revalidatePath("/referrals");
  return { ok: true, message: accept ? "Accepted. They can now see your name and email to send you their CV." : "Declined. They've been told kindly." };
}
