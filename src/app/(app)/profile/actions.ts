"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements, withinLimit } from "@/lib/entitlements";
import { sniffImageType } from "@/lib/image";
import { createClient } from "@/lib/supabase/server";
import {
  RECORD_SCHEMAS,
  normaliseSkillName,
  personalSchema,
  professionalSchema,
  skillSchema,
  skillUpdateSchema,
  variantSchema,
  type RecordKind,
} from "@/lib/validation/profile";

const idSchema = z.uuid();

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

function invalid(error: z.ZodError): ActionResult<never> {
  return fail("Check the highlighted fields.", z.flattenError(error).fieldErrors as Record<string, string[]>);
}

function dbFailure(context: string, error: { code?: string; message?: string }): ActionResult<never> {
  console.error(`[profile] ${context}`, error);
  return fail("We couldn't save that. Please try again.");
}

function done(message = "Saved."): ActionResult {
  revalidatePath("/profile", "layout");
  revalidatePath("/overview");
  return { ok: true, message };
}

const EXPIRED = "Your session has expired. Please sign in again.";

// ---------------------------------------------------------------------------
// Single-record sections
// ---------------------------------------------------------------------------

export async function savePersonal(input: unknown): Promise<ActionResult> {
  const parsed = personalSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("candidate_profiles").update(parsed.data).eq("user_id", userId);
  return error ? dbFailure("personal", error) : done();
}

export async function saveProfessional(input: unknown): Promise<ActionResult> {
  const parsed = professionalSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("candidate_profiles").update(parsed.data).eq("user_id", userId);
  return error ? dbFailure("professional", error) : done();
}

// ---------------------------------------------------------------------------
// Repeating records: experience, education, certifications, portfolio
// ---------------------------------------------------------------------------

function recordConfig(kind: unknown) {
  return typeof kind === "string" && kind in RECORD_SCHEMAS ? RECORD_SCHEMAS[kind as RecordKind] : null;
}

export async function saveRecord(kind: RecordKind, id: string | null, input: unknown): Promise<ActionResult> {
  const config = recordConfig(kind);
  if (!config) return fail("Unknown section.");
  if (id !== null && !idSchema.safeParse(id).success) return fail("That item no longer exists.");
  const parsed = config.schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  if (id) {
    const { data, error } = await supabase.from(config.table).update(parsed.data).eq("id", id).eq("user_id", userId).select("id");
    if (error) return dbFailure(`update ${kind}`, error);
    if (!data?.length) return fail("That item no longer exists. Refresh the page.");
  } else {
    const { error } = await supabase.from(config.table).insert({ ...parsed.data, user_id: userId });
    if (error) return dbFailure(`insert ${kind}`, error);
  }
  return done();
}

export async function deleteRecord(kind: RecordKind, id: string): Promise<ActionResult> {
  const config = recordConfig(kind);
  if (!config || !idSchema.safeParse(id).success) return fail("That item no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from(config.table).delete().eq("id", id).eq("user_id", userId);
  return error ? dbFailure(`delete ${kind}`, error) : done("Deleted.");
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export async function addSkill(input: unknown): Promise<ActionResult> {
  const parsed = skillSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  const normalized = normaliseSkillName(parsed.data.name);
  const display = parsed.data.name.trim().replace(/\s+/g, " ");

  // Shared vocabulary: add the skill if nobody has used it before.
  const { error: upsertError } = await supabase
    .from("skills")
    .upsert({ name: display, normalized_name: normalized, category: parsed.data.category }, { onConflict: "normalized_name", ignoreDuplicates: true });
  if (upsertError) return dbFailure("skill vocabulary", upsertError);

  const { data: skill, error: findError } = await supabase.from("skills").select("id").eq("normalized_name", normalized).single();
  if (findError || !skill) return dbFailure("skill lookup", findError ?? {});

  const { error } = await supabase.from("profile_skills").insert({
    user_id: userId,
    skill_id: skill.id,
    proficiency: parsed.data.proficiency,
    years_experience: parsed.data.years_experience,
  });
  if (error?.code === "23505") return fail(`${display} is already in your skills.`, { name: ["Already added"] });
  return error ? dbFailure("add skill", error) : done("Skill added.");
}

export async function updateSkill(id: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That skill no longer exists.");
  const parsed = skillUpdateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("profile_skills").update(parsed.data).eq("id", id).eq("user_id", userId);
  return error ? dbFailure("update skill", error) : done();
}

export async function removeSkill(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That skill no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("profile_skills").delete().eq("id", id).eq("user_id", userId);
  return error ? dbFailure("remove skill", error) : done("Skill removed.");
}

// ---------------------------------------------------------------------------
// Profile photo (private bucket, shown through short-lived signed URLs)
// ---------------------------------------------------------------------------

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export async function uploadPhoto(formData: FormData): Promise<ActionResult> {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return fail("Choose an image to upload.");
  if (file.size > MAX_PHOTO_BYTES) return fail("That image is over 2 MB. Please choose a smaller one.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffImageType(bytes);
  if (!ext) return fail("Use a PNG, JPG or WebP image.");

  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  const { data: profile } = await supabase.from("candidate_profiles").select("photo_path").eq("user_id", userId).single();
  const path = `${userId}/photo-${Date.now()}.${ext}`;
  const contentType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;

  const { error: uploadError } = await supabase.storage.from("avatars").upload(path, bytes, { contentType, upsert: false });
  if (uploadError) return dbFailure("photo upload", uploadError);

  const { error } = await supabase.from("candidate_profiles").update({ photo_path: path }).eq("user_id", userId);
  if (error) {
    await supabase.storage.from("avatars").remove([path]);
    return dbFailure("photo path", error);
  }
  if (profile?.photo_path) await supabase.storage.from("avatars").remove([profile.photo_path]);
  return done("Photo updated.");
}

export async function removePhoto(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: profile } = await supabase.from("candidate_profiles").select("photo_path").eq("user_id", userId).single();
  const { error } = await supabase.from("candidate_profiles").update({ photo_path: null }).eq("user_id", userId);
  if (error) return dbFailure("remove photo", error);
  if (profile?.photo_path) await supabase.storage.from("avatars").remove([profile.photo_path]);
  return done("Photo removed.");
}

// ---------------------------------------------------------------------------
// Profile variants
// ---------------------------------------------------------------------------

/** Keeps only ids that belong to this user, so a variant can't reference others' records. */
async function ownIds(supabase: Awaited<ReturnType<typeof createClient>>, table: string, userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  const { data } = await supabase.from(table).select("id").eq("user_id", userId).in("id", ids);
  const allowed = new Set((data ?? []).map((r: { id: string }) => r.id));
  return ids.filter((id) => allowed.has(id));
}

export async function saveVariant(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  if (id !== null && !idSchema.safeParse(id).success) return fail("That version no longer exists.");
  const parsed = variantSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  if (!id) {
    const [{ count }, entitlements] = await Promise.all([
      supabase.from("profile_variants").select("id", { count: "exact", head: true }).eq("user_id", userId),
      getEntitlements(supabase, userId),
    ]);
    if (!withinLimit(entitlements.limits, "profile_variants", count ?? 0)) {
      const limit = entitlements.limits.profile_variants ?? 0;
      return fail(
        `Your ${entitlements.planCode} plan includes ${limit} profile version${limit === 1 ? "" : "s"}. Delete one or upgrade to add more.`,
      );
    }
  }

  const v = parsed.data;
  const row = {
    ...v,
    included_experience_ids: await ownIds(supabase, "work_experiences", userId, v.included_experience_ids),
    included_skill_ids: await ownIds(supabase, "profile_skills", userId, v.included_skill_ids),
    included_education_ids: await ownIds(supabase, "educations", userId, v.included_education_ids),
    included_portfolio_ids: await ownIds(supabase, "portfolio_items", userId, v.included_portfolio_ids),
  };

  // Only one default: clear the old one first.
  if (v.is_default) {
    let clear = supabase.from("profile_variants").update({ is_default: false }).eq("user_id", userId).eq("is_default", true);
    if (id) clear = clear.neq("id", id);
    const { error } = await clear;
    if (error) return dbFailure("clear default", error);
  }

  const result = id
    ? await supabase.from("profile_variants").update(row).eq("id", id).eq("user_id", userId).select("id").maybeSingle()
    : await supabase.from("profile_variants").insert({ ...row, user_id: userId }).select("id").single();

  if (result.error?.code === "23505") return fail("You already have a version with that name.", { name: ["Name already used"] });
  if (result.error) return dbFailure("save variant", result.error);
  if (!result.data) return fail("That version no longer exists. Refresh the page.");
  revalidatePath("/profile", "layout");
  return { ok: true, message: "Saved.", data: { id: result.data.id } };
}

export async function deleteVariant(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That version no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("profile_variants").delete().eq("id", id).eq("user_id", userId);
  return error ? dbFailure("delete variant", error) : done("Deleted.");
}
