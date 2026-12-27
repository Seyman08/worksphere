"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { loadListingContext, loadProfileFacts } from "@/server/ai/context";
import { practiceFeedback, practiceQuestions, type PracticeFeedback, type PracticeQuestion } from "@/server/ai/generators";
import { AiNotConfiguredError, AiProviderError, isAiConfigured } from "@/server/ai/provider";

const EXPIRED = "Your session has expired. Please sign in again.";
const id = z.string().uuid();

/** Signed in, AI on, plan allows it, and at least one AI use left this month. */
async function ready() {
  if (!isAiConfigured()) return { error: "AI isn't set up on this server yet." } as const;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return { error: EXPIRED } as const;
  const [ent, { data: used }] = await Promise.all([getEntitlements(supabase, userId), supabase.rpc("my_ai_usage_this_month")]);
  if (!ent.features.ai_cv) return { error: "Interview practice is part of the Pro and Premium plans." } as const;
  const monthly = ent.limits.ai_generations_monthly ?? 0;
  if (Number(used ?? 0) >= monthly) return { error: `You've used all ${monthly} AI uses this month. They reset on the 1st. Invite friends to get more.` } as const;
  return { supabase, userId } as const;
}

function aiError(error: unknown): string {
  if (error instanceof AiNotConfiguredError) return error.message;
  if (error instanceof AiProviderError) return error.status === 429 ? "The AI service is busy. Try again in a minute." : "The AI service had a problem. Please try again.";
  return (error as Error).message || "Something went wrong. Please try again.";
}

/** Writes the interviewer's questions for this job (1 AI use). */
export async function startPractice(applicationId: string): Promise<ActionResult<{ id: string; questions: PracticeQuestion[] }>> {
  if (!id.safeParse(applicationId).success) return fail("Choose a job to practise for.");
  const r = await ready();
  if ("error" in r) return fail(r.error ?? "Something went wrong.");
  const { supabase, userId } = r;
  const ctx = await loadListingContext(supabase, userId, applicationId);
  if (!ctx) return fail("That application no longer exists.");
  try {
    const facts = await loadProfileFacts(supabase, userId);
    const { questions, meta } = await practiceQuestions(facts, ctx.listing);
    const { data: row, error } = await supabase
      .from("ai_generations")
      .insert({
        user_id: userId,
        kind: "interview_practice",
        application_id: applicationId,
        provider: meta.provider,
        model: meta.model,
        input_refs: { applicationId, step: "questions" },
        output: questions.map((q, i) => `${i + 1}. ${q.question}`).join("\n"),
        output_structured: { questions },
        status: "draft",
        input_tokens: meta.inputTokens,
        output_tokens: meta.outputTokens,
      })
      .select("id")
      .single();
    if (error || !row) return fail("We couldn't save the practice. Please try again.");
    return { ok: true, data: { id: row.id as string, questions } };
  } catch (error) {
    console.error("[coach] questions", error);
    return fail(aiError(error));
  }
}

const answersSchema = z.array(z.string().max(4000)).min(1).max(8);

/** Feedback on every answer at once (1 AI use), kept with the session. */
export async function finishPractice(practiceId: string, answers: string[]): Promise<ActionResult<{ feedback: PracticeFeedback }>> {
  const a = answersSchema.safeParse(answers);
  if (!id.safeParse(practiceId).success || !a.success) return fail("Answer at least one question first.");
  if (!a.data.some((x) => x.trim().length >= 10)) return fail("Write or say a little more before asking for feedback.");
  const r = await ready();
  if ("error" in r) return fail(r.error ?? "Something went wrong.");
  const { supabase, userId } = r;
  const { data: session } = await supabase.from("ai_generations").select("id, application_id, output_structured").eq("id", practiceId).eq("user_id", userId).eq("kind", "interview_practice").maybeSingle();
  const questions = ((session?.output_structured as { questions?: PracticeQuestion[] } | null)?.questions ?? []).slice(0, a.data.length);
  if (!session?.application_id || !questions.length) return fail("That practice session no longer exists.");
  const ctx = await loadListingContext(supabase, userId, session.application_id as string);
  if (!ctx) return fail("That application no longer exists.");
  try {
    const facts = await loadProfileFacts(supabase, userId);
    const qa = questions.map((q, i) => ({ question: q.question, answer: a.data[i] ?? "" }));
    const { feedback, meta } = await practiceFeedback(facts, ctx.listing, qa);
    const structured = { questions, answers: a.data, feedback };
    // The feedback counts as its own AI use; the session keeps everything together.
    await supabase.from("ai_generations").insert({
      user_id: userId,
      kind: "interview_practice",
      application_id: session.application_id,
      provider: meta.provider,
      model: meta.model,
      input_refs: { practiceId, step: "feedback" },
      output: feedback.overall,
      output_structured: structured,
      status: "approved",
      input_tokens: meta.inputTokens,
      output_tokens: meta.outputTokens,
    });
    await supabase.from("ai_generations").update({ output_structured: structured, status: "approved" }).eq("id", practiceId).eq("user_id", userId);
    return { ok: true, data: { feedback } };
  } catch (error) {
    console.error("[coach] feedback", error);
    return fail(aiError(error));
  }
}
