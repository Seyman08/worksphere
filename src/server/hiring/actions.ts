"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import {
  STAGES,
  STAGE_FOR_APPLICANT,
  applySchema,
  hiringError,
  messageSchema,
  noteSchema,
  paymentsConfigured,
  postPrice,
  postSchema,
  type Stage,
} from "@/lib/hiring";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { stripe } from "@/server/billing/stripe";
import { visitorCurrency } from "@/server/location";
import { notifyAdmins, notifyUser } from "./notify";

const EXPIRED = "Your session has expired. Please sign in again.";
const id = z.uuid();
const base = () => publicEnv.siteUrl.replace(/\/$/, "");
const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;

async function ctx() {
  const supabase = await createClient();
  const user = await getCurrentUser();
  return { supabase, user };
}

/** Who's on each side of an application, for notices. */
async function parties(appId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("hosted_applications")
    .select("applicant_id, applicant_snapshot, post:job_posts(id, title, employer_id, company_name)")
    .eq("id", appId)
    .maybeSingle();
  if (!data) return null;
  const post = (Array.isArray(data.post) ? data.post[0] : data.post) as { id: string; title: string; employer_id: string; company_name: string };
  const name = (data.applicant_snapshot as { name?: string } | null)?.name ?? "An applicant";
  return { admin, applicantId: data.applicant_id as string, applicantName: name, post };
}

// ---------------------------------------------------------------------------
// Employer: posts
// ---------------------------------------------------------------------------

export async function savePost(postId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  const parsed = postSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  const { questions, ...v } = parsed.data;

  let saved: string;
  if (postId) {
    if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
    const { data, error } = await supabase.from("job_posts").update(v).eq("id", postId).select("id").maybeSingle();
    if (error || !data) return fail("You can only edit drafts and posts that need changes.");
    saved = postId;
    await supabase.from("job_post_questions").delete().eq("post_id", postId);
  } else {
    const { data, error } = await supabase.from("job_posts").insert({ ...v, employer_id: user.id }).select("id").single();
    if (error || !data) {
      console.error("[hiring] create post", error?.message);
      return fail("We couldn't save the post. Please try again.");
    }
    saved = data.id as string;
  }
  if (questions.length) {
    const { error } = await supabase
      .from("job_post_questions")
      .insert(questions.map((q, i) => ({ post_id: saved, position: i, prompt: q.prompt, kind: q.kind, required: q.required })));
    if (error) return fail("The post saved, but the questions didn't. Please try again.");
  }
  revalidatePath("/hiring");
  revalidatePath(`/hiring/${saved}`);
  return { ok: true, data: { id: saved }, message: "Saved." };
}

export async function deletePost(postId: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
  const { data } = await supabase.from("job_posts").delete().eq("id", postId).select("id");
  if (!data?.length) return fail("Only drafts can be deleted. Close a live post instead.");
  revalidatePath("/hiring");
  redirect("/hiring");
}

export async function submitPost(postId: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
  const { error } = await supabase.rpc("submit_job_post", { p_post: postId });
  if (error) return fail(hiringError(error.message));
  const { data: post } = await supabase.from("job_posts").select("title, company_name").eq("id", postId).maybeSingle();
  await notifyAdmins(createAdminClient(), {
    title: "A job post is waiting for review",
    body: post ? `${post.title} at ${post.company_name}` : undefined,
    link: "/admin/posts",
  });
  revalidatePath(`/hiring/${postId}`);
  return { ok: true, message: "Sent for review. We'll let you know when it's approved." };
}

export async function closePost(postId: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
  const { error } = await supabase.rpc("close_job_post", { p_post: postId });
  if (error) return fail(hiringError(error.message));
  revalidatePath(`/hiring/${postId}`);
  revalidatePath("/hiring");
  return { ok: true, message: "Closed. It no longer takes applications." };
}

/** Sends the employer to Stripe to pay for an approved post. */
export async function startPostCheckout(postId: string): Promise<ActionResult> {
  if (!paymentsConfigured()) return fail("Payments aren't set up on this site yet.");
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
  const { data: post } = await supabase.from("job_posts").select("id, title, status, employer_id").eq("id", postId).maybeSingle();
  if (!post || post.employer_id !== user.id) return fail("We couldn't find that post.");
  if (post.status !== "approved") return fail("Only approved posts can be paid for.");

  const price = postPrice(await visitorCurrency(user.id));
  let url: string | null = null;
  try {
    const session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        customer_email: user.email || undefined,
        client_reference_id: user.id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: price.currency,
              unit_amount: price.amount,
              product_data: { name: `Job post on Worksphere (${price.days} days)`, description: String(post.title).slice(0, 200) },
            },
          },
        ],
        metadata: { kind: "job_post", job_post_id: post.id as string, user_id: user.id },
        payment_intent_data: { metadata: { kind: "job_post", job_post_id: post.id as string } },
        success_url: `${base()}/hiring/${post.id}?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base()}/hiring/${post.id}?cancelled=1`,
      },
      // One open checkout per post per hour, so a double click doesn't make two.
      { idempotencyKey: `job-post-${post.id}-${Math.floor(Date.now() / 3_600_000)}` },
    );
    url = session.url;
  } catch (error) {
    console.error("[hiring] checkout", error);
    return fail("We couldn't start the payment. Please try again.");
  }
  if (!url) return fail("We couldn't start the payment. Please try again.");
  redirect(url);
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export async function reviewPost(postId: string, approve: boolean, note: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user?.isAdmin) return fail("You don't have permission to do that.");
  if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
  const { error } = await supabase.rpc("review_job_post", { p_post: postId, p_approve: approve, p_note: note.slice(0, 2000) || null });
  if (error) return fail(hiringError(error.message));
  // Free launch: with payments off, an approved post goes live straight away.
  const free = approve && !paymentsConfigured();
  if (free) {
    const { error: e } = await supabase.rpc("activate_job_post", { p_post: postId, p_payment_reference: null });
    if (e) return fail(hiringError(e.message));
  }
  const { data: post } = await supabase.from("job_posts").select("employer_id, title").eq("id", postId).maybeSingle();
  if (post) {
    await notifyUser(createAdminClient(), post.employer_id as string, free
      ? { title: `"${post.title as string}" is live`, body: "Approved and published for 30 days. People can now find it on Discover and apply.", link: `/hiring/${postId}` }
      : approve
        ? { title: `"${post.title as string}" was approved`, body: "Pay to publish it for 30 days.", link: `/hiring/${postId}` }
        : { title: `"${post.title as string}" needs changes`, body: note.slice(0, 400), link: `/hiring/${postId}` });
  }
  revalidatePath("/admin/posts");
  revalidatePath(`/hiring/${postId}`);
  return { ok: true, message: free ? "Approved and published for 30 days (posting is free while payments are off)." : approve ? "Approved. The employer has been told to pay." : "Sent back with your note." };
}

/** Admins can publish an approved post without payment (for testing or partners). */
export async function publishPostFree(postId: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user?.isAdmin) return fail("You don't have permission to do that.");
  if (!id.safeParse(postId).success) return fail("We couldn't find that post.");
  const { error } = await supabase.rpc("activate_job_post", { p_post: postId, p_payment_reference: null });
  if (error) return fail(hiringError(error.message));
  const { data: post } = await supabase.from("job_posts").select("employer_id, title").eq("id", postId).maybeSingle();
  if (post) await notifyUser(createAdminClient(), post.employer_id as string, { title: `"${post.title as string}" is live`, body: "People can now find it on Discover and apply.", link: `/hiring/${postId}` });
  revalidatePath("/admin/posts");
  revalidatePath(`/hiring/${postId}`);
  return { ok: true, message: "Published for 30 days, free." };
}

// ---------------------------------------------------------------------------
// Employer: applicants
// ---------------------------------------------------------------------------

export async function setStage(appId: string, stage: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(appId).success || !(stage in STAGES)) return fail("Choose a stage.");
  const { error } = await supabase.rpc("set_hosted_stage", { p_app: appId, p_stage: stage });
  if (error) return fail(hiringError(error.message));
  const p = await parties(appId);
  if (p && stage !== "new") {
    await notifyUser(p.admin, p.applicantId, {
      title: `${p.post.company_name}: ${STAGE_FOR_APPLICANT[stage as Stage]}`,
      body: `Your application for ${p.post.title} was updated.`,
      link: `/applications/direct/${appId}`,
    });
  }
  revalidatePath(`/hiring/${p?.post.id ?? ""}`);
  return { ok: true, message: `Moved to ${STAGES[stage as Stage]}.` };
}

export async function rateApplication(appId: string, rating: number | null): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(appId).success || (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5))) return fail("Choose 1 to 5 stars.");
  const { error } = await supabase.rpc("rate_hosted_application", { p_app: appId, p_rating: rating });
  if (error) return fail(hiringError(error.message));
  return { ok: true, message: rating ? `Rated ${rating} out of 5.` : "Rating cleared." };
}

export async function addNote(appId: string, body: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  const text = noteSchema.safeParse(body);
  if (!id.safeParse(appId).success || !text.success) return fail("Write a note.");
  const { error } = await supabase.rpc("add_hosted_note", { p_app: appId, p_body: text.data });
  if (error) return fail(hiringError(error.message));
  revalidatePath(`/hiring`, "layout");
  return { ok: true, message: "Note added." };
}

// ---------------------------------------------------------------------------
// Both sides: messages
// ---------------------------------------------------------------------------

export async function sendMessage(appId: string, body: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  const text = messageSchema.safeParse(body);
  if (!id.safeParse(appId).success || !text.success) return fail("Write a message.");
  const { error } = await supabase.rpc("send_hosted_message", { p_app: appId, p_body: text.data });
  if (error) return fail(hiringError(error.message));
  const p = await parties(appId);
  if (p) {
    const fromEmployer = user.id === p.post.employer_id;
    await notifyUser(p.admin, fromEmployer ? p.applicantId : p.post.employer_id, {
      title: fromEmployer ? `New message from ${p.post.company_name}` : `New message from ${p.applicantName}`,
      body: text.data.slice(0, 200),
      link: fromEmployer ? `/applications/direct/${appId}` : `/hiring/${p.post.id}/applicants/${appId}`,
    });
  }
  revalidatePath("/hiring", "layout");
  revalidatePath(`/applications/direct/${appId}`);
  return { ok: true, message: "Sent." };
}

// ---------------------------------------------------------------------------
// Applicant
// ---------------------------------------------------------------------------

export async function applyToPost(input: unknown): Promise<ActionResult<{ id: string }>> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  const parsed = applySchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  const v = parsed.data;
  const { data, error } = await supabase.rpc("apply_to_job_post", {
    p_post: v.post_id,
    p_cv_version: v.cv_version_id,
    p_cover_letter: v.cover_letter,
    p_answers: v.answers,
    p_proposal_amount: v.proposal_amount,
    p_proposal_currency: v.proposal_currency,
    p_proposal_days: v.proposal_days,
    p_proposal_text: v.proposal_text,
  });
  if (error || !data) return fail(hiringError(error?.message));
  const appId = data as string;
  const p = await parties(appId);
  if (p) {
    await notifyUser(p.admin, p.post.employer_id, {
      title: `New applicant for ${p.post.title}`,
      body: `${p.applicantName} applied.`,
      link: `/hiring/${p.post.id}/applicants/${appId}`,
    });
  }
  revalidatePath("/applications");
  return { ok: true, data: { id: appId }, message: "Application sent." };
}

export async function withdrawApplication(appId: string): Promise<ActionResult> {
  const { supabase, user } = await ctx();
  if (!user) return fail(EXPIRED);
  if (!id.safeParse(appId).success) return fail("We couldn't find that application.");
  const { error } = await supabase.rpc("withdraw_hosted_application", { p_app: appId });
  if (error) return fail(hiringError(error.message));
  const p = await parties(appId);
  if (p) await notifyUser(p.admin, p.post.employer_id, { title: `${p.applicantName} withdrew`, body: p.post.title, link: `/hiring/${p.post.id}/applicants/${appId}` });
  revalidatePath(`/applications/direct/${appId}`);
  return { ok: true, message: "Withdrawn. The employer has been told." };
}
