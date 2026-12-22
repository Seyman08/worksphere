"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { attachSchema, documentMetaSchema, type DocumentKind } from "@/lib/validation/documents";
import { MAX_UPLOAD_BYTES, detectFileKind, extractText, safeFileName } from "./files";

const idSchema = z.uuid();
const EXPIRED = "Your session has expired. Please sign in again.";

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}
type Db = Awaited<ReturnType<typeof createClient>>;

function dbFailure(context: string, error: unknown): ActionResult<never> {
  console.error(`[documents] ${context}`, error);
  return fail("Something went wrong saving your document. Please try again.");
}

/** Validates the file, checks the storage quota, uploads, extracts text, records the version. */
type StoreResult = { ok: false; error: string; log?: unknown } | { ok: true; versionId: string; extraction: string };

async function storeVersion(supabase: Db, userId: string, documentId: string, file: File, versionNumber: number, origin: "upload" | "ai_generated" = "upload", aiGenerationId: string | null = null): Promise<StoreResult> {
  if (file.size === 0) return { ok: false, error: "That file is empty." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "Files can be up to 4 MB. Try saving a smaller PDF." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectFileKind(bytes, file.name);
  if (!kind) return { ok: false, error: "Upload a PDF, Word (.docx), text, PNG or JPEG file." };

  const [{ data: used }, entitlements] = await Promise.all([supabase.rpc("my_storage_bytes"), getEntitlements(supabase, userId)]);
  const limitMb = entitlements.limits.document_storage_mb ?? 0;
  if (Number(used ?? 0) + file.size > limitMb * 1024 * 1024) {
    return { ok: false, error: `This would go over your ${limitMb} MB of document storage. Delete old versions or documents to make room.` };
  }

  const extraction = await extractText(bytes, kind);
  const fileName = safeFileName(file.name, kind.ext);
  const path = `${userId}/${documentId}/v${versionNumber}-${crypto.randomUUID().slice(0, 8)}-${fileName}`;
  const { error: uploadError } = await supabase.storage.from("documents").upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (uploadError) return { ok: false, error: "We couldn't upload that file. Please try again.", log: uploadError };

  const checksum = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const { data: version, error } = await supabase
    .from("document_versions")
    .insert({
      document_id: documentId,
      user_id: userId,
      version_number: versionNumber,
      storage_path: path,
      file_name: fileName,
      mime_type: kind.mime,
      size_bytes: file.size,
      checksum_sha256: checksum,
      origin,
      ai_generation_id: aiGenerationId,
      extracted_text: extraction.text,
      extraction_status: extraction.status,
    })
    .select("id")
    .single();
  if (error || !version) {
    await supabase.storage.from("documents").remove([path]);
    return { ok: false, error: "We couldn't save that file. Please try again.", log: error };
  }
  await supabase.from("documents").update({ current_version_id: version.id }).eq("id", documentId).eq("user_id", userId);
  return { ok: true, versionId: version.id as string, extraction: extraction.status };
}

export async function uploadDocument(formData: FormData): Promise<ActionResult> {
  const file = formData.get("file");
  if (!(file instanceof File)) return fail("Choose a file to upload.");
  const parsed = documentMetaSchema.safeParse({
    name: String(formData.get("name") || file.name.replace(/\.[^.]+$/, "")).slice(0, 200),
    kind: formData.get("kind") ?? "cv",
    description: formData.get("description") ?? "",
    tags: formData.get("tags") ?? "",
    target_role: formData.get("target_role") ?? "",
    profile_variant_id: formData.get("profile_variant_id") ?? "",
  });
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  const { data: doc, error } = await supabase.from("documents").insert({ ...parsed.data, user_id: userId }).select("id").single();
  if (error || !doc) return dbFailure("create", error);

  const stored = await storeVersion(supabase, userId, doc.id, file, 1);
  if (!stored.ok) {
    await supabase.from("documents").delete().eq("id", doc.id);
    if (stored.log) console.error("[documents] store", stored.log);
    return fail(stored.error);
  }
  revalidatePath("/documents");
  // Sign-up saves the CV in the background and stays on its own page.
  if (formData.get("stay") === "1") return { ok: true, message: "Saved to your documents." };
  redirect(`/documents/${doc.id}?uploaded=1${stored.extraction === "ok" ? "" : `&extraction=${stored.extraction}`}`);
}

export async function uploadNewVersion(documentId: string, formData: FormData): Promise<ActionResult> {
  if (!idSchema.safeParse(documentId).success) return fail("That document no longer exists.");
  const file = formData.get("file");
  if (!(file instanceof File)) return fail("Choose a file to upload.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: latest } = await supabase
    .from("document_versions")
    .select("version_number")
    .eq("document_id", documentId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: doc } = await supabase.from("documents").select("id").eq("id", documentId).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (!doc) return fail("That document no longer exists.");

  const stored = await storeVersion(supabase, userId, documentId, file, (latest?.version_number ?? 0) + 1);
  if (!stored.ok) {
    if (stored.log) console.error("[documents] store", stored.log);
    return fail(stored.error);
  }
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/documents");
  return { ok: true, message: stored.extraction === "ok" ? "New version uploaded." : "New version uploaded, but we couldn't read its text (it may be a scanned image)." };
}

export async function updateDocument(documentId: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(documentId).success) return fail("That document no longer exists.");
  const parsed = documentMetaSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("documents").update(parsed.data).eq("id", documentId).eq("user_id", userId);
  if (error) return dbFailure("update", error);
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/documents");
  return { ok: true, message: "Saved." };
}

export async function setPreferredCv(documentId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(documentId).success) return fail("That document no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: doc } = await supabase.from("documents").select("kind").eq("id", documentId).eq("user_id", userId).maybeSingle();
  if ((doc?.kind as DocumentKind | undefined) !== "cv") return fail("Only CVs can be marked as preferred.");
  // Only one preferred CV: clear the old one first.
  await supabase.from("documents").update({ is_preferred: false }).eq("user_id", userId).eq("is_preferred", true).neq("id", documentId);
  const { error } = await supabase.from("documents").update({ is_preferred: true }).eq("id", documentId).eq("user_id", userId);
  if (error) return dbFailure("preferred", error);
  revalidatePath("/documents");
  revalidatePath(`/documents/${documentId}`);
  return { ok: true, message: "Marked as your preferred CV." };
}

/** Permanently deletes a document, all its versions and their stored files. */
export async function deleteDocument(documentId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(documentId).success) return fail("That document no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: versions } = await supabase.from("document_versions").select("storage_path").eq("document_id", documentId).eq("user_id", userId);
  const paths = (versions ?? []).map((v) => v.storage_path as string);
  if (paths.length) {
    const { error: removeError } = await supabase.storage.from("documents").remove(paths);
    if (removeError) return dbFailure("remove files", removeError);
  }
  const { error } = await supabase.from("documents").delete().eq("id", documentId).eq("user_id", userId);
  if (error) return dbFailure("delete", error);
  revalidatePath("/documents");
  redirect("/documents?deleted=1");
}

export async function deleteVersion(versionId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(versionId).success) return fail("That version no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: v } = await supabase.from("document_versions").select("id, document_id, storage_path").eq("id", versionId).eq("user_id", userId).maybeSingle();
  if (!v) return fail("That version no longer exists.");
  const { count } = await supabase.from("document_versions").select("id", { count: "exact", head: true }).eq("document_id", v.document_id);
  if ((count ?? 0) <= 1) return fail("This is the only version. Delete the whole document instead.");

  await supabase.storage.from("documents").remove([v.storage_path as string]);
  const { error } = await supabase.from("document_versions").delete().eq("id", versionId).eq("user_id", userId);
  if (error) return dbFailure("delete version", error);
  // If it was current, point at the newest remaining version.
  const { data: newest } = await supabase.from("document_versions").select("id").eq("document_id", v.document_id).order("version_number", { ascending: false }).limit(1).maybeSingle();
  if (newest) await supabase.from("documents").update({ current_version_id: newest.id }).eq("id", v.document_id).eq("user_id", userId);
  revalidatePath(`/documents/${v.document_id}`);
  return { ok: true, message: "Version deleted." };
}

/** Short-lived download link (60 seconds) for one version. */
export async function getDownloadUrl(versionId: string, inline = false): Promise<ActionResult<{ url: string }>> {
  if (!idSchema.safeParse(versionId).success) return fail("That file no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { data: v } = await supabase.from("document_versions").select("storage_path, file_name").eq("id", versionId).eq("user_id", userId).maybeSingle();
  if (!v) return fail("That file no longer exists.");
  const { data, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(v.storage_path as string, 60, inline ? undefined : { download: v.file_name as string });
  if (error || !data) return dbFailure("signed url", error);
  return { ok: true, data: { url: data.signedUrl } };
}

export async function attachToRecord(input: unknown): Promise<ActionResult> {
  const parsed = attachSchema.safeParse(input);
  if (!parsed.success) return fail("Choose a document.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("application_documents").insert({ ...parsed.data, user_id: userId });
  if (error?.code === "23505") return { ok: true, message: "Already attached." };
  if (error) return dbFailure("attach", error);
  if (parsed.data.purpose === "cv") {
    await supabase.from("applications").update({ cv_document_version_id: parsed.data.document_version_id }).eq("id", parsed.data.application_id).eq("user_id", userId);
  }
  await supabase.from("application_events").insert({
    application_id: parsed.data.application_id,
    user_id: userId,
    event_type: "document_attached",
    title: parsed.data.purpose === "cv" ? "CV attached" : "Document attached",
    origin: "manual",
  });
  for (const base of ["/applications", "/freelance"]) revalidatePath(`${base}/${parsed.data.application_id}`);
  return { ok: true, message: "Attached." };
}

export async function detachFromRecord(applicationId: string, versionId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(applicationId).success || !idSchema.safeParse(versionId).success) return fail("That attachment no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("application_documents").delete().eq("application_id", applicationId).eq("document_version_id", versionId).eq("user_id", userId);
  if (error) return dbFailure("detach", error);
  await supabase.from("applications").update({ cv_document_version_id: null }).eq("id", applicationId).eq("user_id", userId).eq("cv_document_version_id", versionId);
  for (const base of ["/applications", "/freelance"]) revalidatePath(`${base}/${applicationId}`);
  return { ok: true, message: "Removed." };
}
