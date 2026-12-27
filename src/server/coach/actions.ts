"use server";

import { TOO_FAST, allow } from "@/server/rate-limit";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { loadListingContext, loadProfileFacts } from "@/server/ai/context";
import { interviewNext, practiceFeedback, practiceQuestions, type InterviewIntent, type PracticeFeedback, type PracticeQuestion } from "@/server/ai/generators";
import { pairUp, type InterviewTurn } from "@/lib/interview";
import { interviewQuestionsFor } from "@/server/trust/load";
import { AiNotConfiguredError, AiProviderError, isAiConfigured } from "@/server/ai/provider";

const EXPIRED = "Your session has expired. Please sign in again.";
const id = z.string().uuid();

/** Signed in, AI on, plan allows it, and enough AI uses left this month (an interview needs 2). */
async function ready(needed = 1) {
  if (!isAiConfigured()) return { error: "AI isn't set up on this server yet." } as const;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return { error: EXPIRED } as const;
  const [ent, { data: used }] = await Promise.all([getEntitlements(supabase, userId), supabase.rpc("my_ai_usage_this_month")]);
  if (!ent.features.ai_cv) return { error: "Interview practice is part of the Pro and Premium plans." } as const;
  const monthly = ent.limits.ai_generations_monthly ?? 0;
  const left = monthly - Number(used ?? 0);
  if (left <= 0) return { error: `You've used all ${monthly} AI uses this month. They reset on the 1st. Invite friends to get more.` } as const;
  if (left < needed) return { error: `A practice interview needs ${needed} AI uses and you have ${left} left this month. They reset on the 1st.` } as const;
  return { supabase, userId } as const;
}

function aiError(error: unknown): string {
  if (error instanceof AiNotConfiguredError) return error.message;
  if (error instanceof AiProviderError) return error.status === 429 ? "The AI service is busy. Try again in a minute." : "The AI service had a problem. Please try again.";
  return (error as Error).message || "Something went wrong. Please try again.";
}

/** Writes the interviewer's questions for this job (1 AI use). */
export async function startPractice(applicationId: string): Promise<ActionResult<{ id: string; questions: PracticeQuestion[]; opening: string }>> {
  if (!id.safeParse(applicationId).success) return fail("Choose a job to practise for.");
  const r = await ready(2);
  if ("error" in r) return fail(r.error ?? "Something went wrong.");
  const { supabase, userId } = r;
  if (!(await allow("interviewStart", userId))) return fail(TOO_FAST);
  const ctx = await loadListingContext(supabase, userId, applicationId);
  if (!ctx) return fail("That application no longer exists.");
  try {
    // Questions members were really asked at this company make the practice closer to the real thing.
    const [facts, shared] = await Promise.all([
      loadProfileFacts(supabase, userId),
      interviewQuestionsFor(supabase, ctx.listing.organisation, 15).catch(() => []),
    ]);
    const { questions, meta } = await practiceQuestions(facts, ctx.listing, 5, shared.map((q) => q.question));
    const raw = (facts.fullName || "").trim().split(/\s+/)[0] ?? "";
    const first = raw ? raw[0]!.toUpperCase() + raw.slice(1) : "";
    const opening = `Hi${first ? ` ${first}` : ""}, thanks for joining. I'll be interviewing you for the ${ctx.listing.title} role${ctx.listing.organisation ? ` at ${ctx.listing.organisation}` : ""}. Let's begin. ${questions[0]!.question}`;
    const live: LiveState = { questions, transcript: [{ role: "interviewer", text: opening, ask: questions[0]!.question }], index: 0, followUps: 0, followedUp: false, turns: 0 };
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
        output_structured: live,
        status: "draft",
        input_tokens: meta.inputTokens,
        output_tokens: meta.outputTokens,
      })
      .select("id")
      .single();
    if (error || !row) return fail("We couldn't save the practice. Please try again.");
    return { ok: true, data: { id: row.id as string, questions, opening } };
  } catch (error) {
    console.error("[coach] questions", error);
    return fail(aiError(error));
  }
}

/** Where a live interview is: the plan, everything said so far, and limits. */
type LiveState = {
  questions: PracticeQuestion[];
  transcript: InterviewTurn[];
  /** The planned question being answered now. */
  index: number;
  followUps: number;
  /** Whether the current planned question has had its follow-up already. */
  followedUp: boolean;
  turns: number;
  done?: boolean;
};

/** At most this many follow-ups in one interview, and one per planned question. */
const MAX_FOLLOW_UPS = 3;
/** Hard cap on answers in one interview (the turns don't count as AI uses). */
const MAX_TURNS = 12;
/** An interview older than this can't be continued. */
const SESSION_HOURS = 3;

const turnSchema = z.string().trim().min(1).max(4000);
const lowerFirst = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

async function loadLive(practiceId: string) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) return { error: EXPIRED } as const;
  const { data: session } = await supabase
    .from("ai_generations")
    .select("id, application_id, output_structured, created_at")
    .eq("id", practiceId)
    .eq("user_id", userId)
    .eq("kind", "interview_practice")
    .maybeSingle();
  const live = session?.output_structured as LiveState | null;
  if (!session?.application_id || !live?.questions?.length || !Array.isArray(live.transcript)) return { error: "That practice interview no longer exists." } as const;
  return { supabase, userId, session, live } as const;
}

/**
 * The candidate's answer, then what the interviewer says next: a short
 * reaction plus a follow-up or the next planned question. Part of the
 * interview's 2 AI uses, so not counted again; capped per interview.
 */
export async function interviewTurn(practiceId: string, answer: string): Promise<ActionResult<{ say: string; done: boolean; question: number; of: number }>> {
  const a = turnSchema.safeParse(answer);
  if (!id.safeParse(practiceId).success || !a.success) return fail("Say or type your answer first.");
  if (!isAiConfigured()) return fail("AI isn't set up on this server yet.");
  const r = await loadLive(practiceId);
  if ("error" in r) return fail(r.error ?? "Something went wrong.");
  const { supabase, userId, session, live } = r;
  if (!(await allow("interviewTurn", userId))) return fail(TOO_FAST);
  if (live.done) return fail("This interview has finished. Get your feedback, or start a new one.");
  if (Date.now() - Date.parse(session.created_at as string) > SESSION_HOURS * 3_600_000) return fail("This interview has timed out. Start a new one.");
  if (live.turns >= MAX_TURNS) return fail("That's the end of this interview. Get your feedback.");
  const ctx = await loadListingContext(supabase, userId, session.application_id as string);
  if (!ctx) return fail("That application no longer exists.");

  const transcript: InterviewTurn[] = [...live.transcript, { role: "candidate", text: a.data }];
  const nextPlanned = live.questions[live.index + 1]?.question ?? null;
  const mayFollowUp = !live.followedUp && live.followUps < MAX_FOLLOW_UPS && live.turns + 1 < MAX_TURNS && a.data.length < 3000;
  let acknowledge = "";
  let followUp: string | null = null;
  let intent: InterviewIntent = "answer";
  try {
    const facts = await loadProfileFacts(supabase, userId);
    ({ intent, acknowledge, followUp } = await interviewNext(facts, ctx.listing, transcript, nextPlanned, mayFollowUp));
  } catch (error) {
    // The interview carries on without the reaction rather than stopping.
    console.error("[coach] turn", error);
  }

  // The question waiting for an answer: the last one the interviewer asked.
  const pendingAsk = [...live.transcript].reverse().find((t) => t.role === "interviewer" && t.ask)?.ask ?? live.questions[live.index]!.question;
  const next: LiveState = { ...live, transcript, turns: live.turns + 1 };
  let say: string;
  let ask: string | undefined;
  if (intent === "repeat" || intent === "amend") {
    // Like a person would: explain or accept the correction, then the same question stands.
    next.transcript = [...live.transcript, { role: "candidate", text: a.data, ...(intent === "repeat" ? { aside: true } : { amends: true }) }];
    ask = pendingAsk;
    say = intent === "repeat" ? acknowledge || `Of course. ${pendingAsk}` : [acknowledge || "Got it, thanks.", `So, ${lowerFirst(pendingAsk)}`].join(" ");
    next.transcript = [...next.transcript, { role: "interviewer", text: say, ask }];
    const { error } = await supabase.from("ai_generations").update({ output_structured: next }).eq("id", practiceId).eq("user_id", userId);
    if (error) return fail("We couldn't save that. Please try again.");
    return { ok: true, data: { say, done: false, question: next.index + 1, of: live.questions.length } };
  }
  if (followUp) {
    ask = followUp;
    next.followUps += 1;
    next.followedUp = true;
    say = [acknowledge, followUp].filter(Boolean).join(" ");
  } else if (nextPlanned && next.turns < MAX_TURNS) {
    next.index += 1;
    next.followedUp = false;
    ask = nextPlanned;
    say = [acknowledge, nextPlanned].filter(Boolean).join(" ");
  } else {
    next.done = true;
    say = [acknowledge, "That's all my questions. Thank you for your time today. Let's look at how you did."].filter(Boolean).join(" ");
  }
  next.transcript = [...transcript, { role: "interviewer", text: say, ...(ask ? { ask } : {}) }];
  const { error } = await supabase.from("ai_generations").update({ output_structured: next }).eq("id", practiceId).eq("user_id", userId);
  if (error) return fail("We couldn't save that answer. Please try again.");
  return { ok: true, data: { say, done: Boolean(next.done), question: next.index + 1, of: live.questions.length } };
}

const answersSchema = z.array(z.string().max(4000)).min(1).max(8);

/** Feedback on the whole interview at once (the interview's second AI use), kept with the session. */
export async function finishPractice(practiceId: string, answers?: string[]): Promise<ActionResult<{ feedback: PracticeFeedback; qa: { question: string; answer: string }[] }>> {
  if (!id.safeParse(practiceId).success) return fail("That practice interview no longer exists.");
  if (!isAiConfigured()) return fail("AI isn't set up on this server yet.");
  const r = await loadLive(practiceId);
  if ("error" in r) return fail(r.error ?? "Something went wrong.");
  const { supabase, userId, session, live } = r;
  // A live interview's transcript, or (older sessions) typed answers to the planned questions.
  let qa = pairUp(live.transcript);
  if (!qa.length && answers) {
    const a = answersSchema.safeParse(answers);
    if (!a.success) return fail("Answer at least one question first.");
    qa = live.questions.slice(0, a.data.length).map((q, i) => ({ question: q.question, answer: a.data[i] ?? "" }));
  }
  qa = qa.slice(0, 12);
  if (!qa.some((x) => x.answer.trim().length >= 10)) return fail("Answer at least one question with a little more before asking for feedback.");
  const ctx = await loadListingContext(supabase, userId, session.application_id as string);
  if (!ctx) return fail("That application no longer exists.");
  try {
    const facts = await loadProfileFacts(supabase, userId);
    const { feedback, meta } = await practiceFeedback(facts, ctx.listing, qa);
    const structured = { ...live, done: true, qa, feedback };
    // The feedback counts as the interview's second AI use; the session keeps everything together.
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
    return { ok: true, data: { feedback, qa } };
  } catch (error) {
    console.error("[coach] feedback", error);
    return fail(aiError(error));
  }
}
