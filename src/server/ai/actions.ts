"use server";

import { TOO_FAST, allow } from "@/server/rate-limit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { analyseCv, interviewPrep, renderCvText, tailorCv, writeCoverLetter, writeProposal, type GenerationKind, type GenerationResult, type TailoredCv } from "./generators";
import { loadListingContext, loadProfileFacts } from "./context";
import { cvToDocx } from "./docx";
import { AiNotConfiguredError, AiProviderError, isAiConfigured } from "./provider";
import { MAX_UPLOAD_BYTES } from "../documents/files";
import { addSkill } from "@/app/(app)/profile/actions";

const idSchema = z.uuid();
// .nullish() makes the key optional (Zod 4 treats a missing key as an error otherwise).
const optionalId = z.union([z.uuid(), z.literal("")]).nullish().transform((v) => v || null);
const EXPIRED = "Your session has expired. Please sign in again.";

const FEATURE: Record<GenerationKind, "ai_cv" | "ai_proposals"> = {
  cv_analysis: "ai_cv",
  cv_tailoring: "ai_cv",
  cover_letter: "ai_cv",
  interview_prep: "ai_cv",
  proposal: "ai_proposals",
};

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

const requestSchema = z.object({
  kind: z.enum(["cv_analysis", "cv_tailoring", "cover_letter", "proposal", "interview_prep"]),
  applicationId: optionalId,
  documentVersionId: optionalId,
  variantId: optionalId,
});

/** Runs one AI generation and saves it as a draft for the user to review. */
export async function runGeneration(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return fail("Choose what to generate.");
  const { kind, applicationId, documentVersionId, variantId } = parsed.data;
  if (!isAiConfigured()) return fail("AI isn't set up on this server yet. Add an AI provider key (see the README).");

  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  if (!(await allow("ai", userId))) return fail(TOO_FAST);

  // Plan checks happen here, on the server.
  const [entitlements, { data: used }] = await Promise.all([getEntitlements(supabase, userId), supabase.rpc("my_ai_usage_this_month")]);
  if (!entitlements.features[FEATURE[kind]]) {
    return fail(kind === "proposal" ? "AI proposal writing is part of the Pro and Premium plans." : "AI CV help is part of the Pro and Premium plans.");
  }
  const monthly = entitlements.limits.ai_generations_monthly ?? 0;
  if (Number(used ?? 0) >= monthly)
    return fail(monthly ? `You've used all ${monthly} AI uses this month. They reset on the 1st. Invite friends to get more.` : "AI help isn't switched on for your account.");

  let result: GenerationResult;
  try {
    const facts = await loadProfileFacts(supabase, userId, variantId);
    if (kind === "cv_analysis") {
      if (!documentVersionId) return fail("Choose a CV to analyse.");
      const { data: version } = await supabase.from("document_versions").select("extracted_text").eq("id", documentVersionId).eq("user_id", userId).maybeSingle();
      if (!version) return fail("That file no longer exists.");
      const ctx = applicationId ? await loadListingContext(supabase, userId, applicationId) : null;
      result = await analyseCv((version.extracted_text as string) ?? "", ctx?.listing ?? null);
    } else {
      if (!applicationId) return fail("Open an application or project first.");
      const ctx = await loadListingContext(supabase, userId, applicationId);
      if (!ctx) return fail("That application no longer exists.");
      result =
        kind === "cv_tailoring"
          ? await tailorCv(facts, ctx.listing)
          : kind === "cover_letter"
            ? await writeCoverLetter(facts, ctx.listing)
            : kind === "proposal"
              ? await writeProposal(facts, ctx.listing, ctx.record)
              : await interviewPrep(facts, ctx.listing, ctx.record.kind === "freelance");
    }
  } catch (error) {
    if (error instanceof AiNotConfiguredError) return fail(error.message);
    const message =
      error instanceof AiProviderError
        ? /billing|free tier|quota.*exceeded|insufficient.*(credit|balance)/i.test(error.message)
          ? "AI needs billing set up on the AI provider's account (its free tier isn't available here). Ask the site owner to turn it on."
          : error.status === 401 || error.status === 403 || (error.status === 400 && /api key/i.test(error.message))
          ? "The AI provider rejected the API key. Check it in the server settings."
          : error.status === 404
            ? "The AI model name wasn't found. Check AI_MODEL in the server settings, or remove it to use the default."
          : error.status === 429
            ? "The AI service is busy or out of credit. Try again shortly."
            : "The AI service had a problem. Please try again."
        : (error as Error).message || "Something went wrong. Please try again.";
    console.error("[ai]", kind, error);
    // Admins (and development) also see the provider's own reason, which never contains the key.
    let isAdmin = false;
    if (error instanceof AiProviderError && process.env.NODE_ENV !== "development") {
      const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
      isAdmin = (roles ?? []).some((r) => r.role === "admin");
    }
    const detail = (process.env.NODE_ENV === "development" || isAdmin) && error instanceof AiProviderError ? ` (${error.status ?? "no status"}: ${error.message.slice(0, 240)})` : "";
    return fail(message + detail);
  }

  const { data: row, error } = await supabase
    .from("ai_generations")
    .insert({
      user_id: userId,
      kind,
      application_id: applicationId,
      document_version_id: documentVersionId,
      profile_variant_id: variantId,
      provider: result.meta.provider,
      model: result.meta.model,
      input_refs: { applicationId, documentVersionId, variantId },
      output: result.output,
      output_structured: result.structured,
      warnings: result.warnings,
      status: "draft",
      input_tokens: result.meta.inputTokens,
      output_tokens: result.meta.outputTokens,
    })
    .select("id")
    .single();
  if (error || !row) {
    console.error("[ai] save", error);
    return fail("We couldn't save the draft. Please try again.");
  }
  if (applicationId) {
    for (const base of ["/applications", "/freelance"]) revalidatePath(`${base}/${applicationId}`);
  }
  if (kind === "cv_analysis") revalidatePath("/documents/[id]", "page");
  revalidatePath("/assistant");
  return { ok: true, data: { id: row.id }, message: "Draft ready for review." };
}

const approveSchema = z.object({
  text: z.string().max(40000).optional(),
  cv: z
    .object({
      headline: z.string().max(200),
      summary: z.string().max(1500),
      experience: z.array(z.object({ id: z.string(), bullets: z.array(z.string().max(400)).max(12) })).max(30),
    })
    .optional(),
});

/**
 * The user has reviewed (and maybe edited) a draft. Only now is anything
 * written to their application.
 */
export async function approveGeneration(id: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That draft no longer exists.");
  const parsed = approveSchema.safeParse(input);
  if (!parsed.success) return fail("Some of your edits are too long.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: gen } = await supabase.from("ai_generations").select("id, kind, application_id, output, output_structured, status").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!gen) return fail("That draft no longer exists.");

  let output = parsed.data.text ?? (gen.output as string);
  let structured = gen.output_structured as Record<string, unknown>;
  if (gen.kind === "cv_tailoring" && parsed.data.cv) {
    // Only the wording can be edited; job titles, employers and dates stay as on the profile.
    const cv = structured.cv as TailoredCv;
    const edited: TailoredCv = {
      ...cv,
      headline: parsed.data.cv.headline,
      summary: parsed.data.cv.summary,
      experience: cv.experience.map((e) => {
        const bullets = parsed.data.cv!.experience.find((x) => x.id === e.id)?.bullets;
        return bullets ? { ...e, bullets: bullets.filter((b) => b.trim()).map((text) => ({ text: text.trim(), check: [] })) } : e;
      }),
    };
    structured = { ...structured, cv: edited };
    output = renderCvText(edited);
  }

  const { error } = await supabase
    .from("ai_generations")
    .update({ status: "approved", approved_at: new Date().toISOString(), output, output_structured: structured })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return fail("We couldn't save that. Please try again.");

  const appId = gen.application_id as string | null;
  if (appId) {
    const patch = gen.kind === "cover_letter" ? { cover_letter: output } : gen.kind === "proposal" ? { proposal_content: output } : null;
    if (patch) await supabase.from("applications").update(patch).eq("id", appId).eq("user_id", userId);
    const label = { cover_letter: "Cover letter approved", proposal: "Proposal approved", cv_tailoring: "Tailored CV approved", interview_prep: "Interview prep saved", cv_analysis: "CV analysed" }[gen.kind as GenerationKind];
    await supabase.from("application_events").insert({ application_id: appId, user_id: userId, event_type: "ai_draft_approved", title: label, detail: "Drafted with AI and reviewed by you.", origin: "manual" });
    for (const base of ["/applications", "/freelance"]) revalidatePath(`${base}/${appId}`);
  }
  revalidatePath("/assistant");
  return { ok: true, message: gen.kind === "cover_letter" ? "Approved and saved to the application." : gen.kind === "proposal" ? "Approved and saved to the project." : "Approved." };
}

export async function discardGeneration(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That draft no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("ai_generations").update({ status: "discarded" }).eq("id", id).eq("user_id", userId);
  if (error) return fail("We couldn't discard that. Please try again.");
  revalidatePath("/assistant");
  return { ok: true, message: "Discarded." };
}

/** Saves an approved tailored CV as a Word document in the library. */
export async function exportCvToDocuments(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That draft no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: gen } = await supabase.from("ai_generations").select("kind, status, output_structured, application_id").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!gen || gen.kind !== "cv_tailoring") return fail("That draft no longer exists.");
  if (gen.status !== "approved") return fail("Review and approve the CV before exporting it.");
  const cv = (gen.output_structured as { cv: TailoredCv }).cv;

  const { data: app } = gen.application_id
    ? await supabase.from("applications").select("title, organisation_name").eq("id", gen.application_id).maybeSingle()
    : { data: null };
  const target = [app?.title, app?.organisation_name].filter(Boolean).join(" at ");
  const buffer = await cvToDocx(cv);
  if (buffer.byteLength > MAX_UPLOAD_BYTES) return fail("That CV is too large to save.");

  const { data: doc, error } = await supabase
    .from("documents")
    .insert({ user_id: userId, kind: "cv", name: `CV${target ? ` for ${target}` : ""}`.slice(0, 200), target_role: app?.title ?? null, description: "Tailored with AI from your profile and approved by you.", tags: ["tailored"] })
    .select("id")
    .single();
  if (error || !doc) return fail("We couldn't create the document. Please try again.");

  const path = `${userId}/${doc.id}/v1-${crypto.randomUUID().slice(0, 8)}-cv.docx`;
  const bytes = new Uint8Array(buffer);
  const { error: uploadError } = await supabase.storage.from("documents").upload(path, bytes, {
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  if (uploadError) {
    await supabase.from("documents").delete().eq("id", doc.id);
    return fail("We couldn't save the file. Please try again.");
  }
  const { data: version } = await supabase
    .from("document_versions")
    .insert({
      document_id: doc.id, user_id: userId, version_number: 1, storage_path: path, file_name: `${cv.name.replace(/[^A-Za-z0-9]+/g, "-") || "CV"}-CV.docx`,
      mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size_bytes: bytes.byteLength, origin: "ai_generated",
      ai_generation_id: id, extracted_text: renderCvText(cv), extraction_status: "ok",
    })
    .select("id")
    .single();
  if (version) {
    await supabase.from("documents").update({ current_version_id: version.id }).eq("id", doc.id);
    if (gen.application_id) {
      await supabase.from("application_documents").insert({ application_id: gen.application_id, document_version_id: version.id, user_id: userId, purpose: "cv" });
      await supabase.from("applications").update({ cv_document_version_id: version.id }).eq("id", gen.application_id).eq("user_id", userId);
    }
  }
  revalidatePath("/documents");
  redirect(`/documents/${doc.id}?exported=1`);
}

/** Adds skills spotted in a CV analysis to the profile (user-confirmed). */
export async function addSkillsToProfile(names: string[]): Promise<ActionResult> {
  const list = z.array(z.string().trim().min(1).max(80)).max(30).safeParse(names);
  if (!list.success || list.data.length === 0) return fail("Choose at least one skill.");
  let added = 0;
  for (const name of list.data) {
    const r = await addSkill({ name, category: "technical", proficiency: "", years_experience: "" });
    if (r.ok) added++;
  }
  return { ok: true, message: added ? `Added ${added} skill${added === 1 ? "" : "s"} to your profile.` : "Those skills are already on your profile." };
}
