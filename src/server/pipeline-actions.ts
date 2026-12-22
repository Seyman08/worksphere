"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cleanDescription } from "@/lib/text";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements, withinLimit } from "@/lib/entitlements";
import { KIND_META, closedStatuses, isValidStatus, statusDef, type Interview, type PipelineKind } from "@/lib/pipeline";
import { createClient } from "@/lib/supabase/server";
import {
  bulkSchema,
  collectionSchema,
  communicationSchema,
  eventSchema,
  interviewSchema,
  recordSchemas,
  savedUpdateSchema,
} from "@/lib/validation/pipeline";

const idSchema = z.uuid();
const kindSchema = z.enum(["employment", "freelance"]);
const EXPIRED = "Your session has expired. Please sign in again.";

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

type Db = Awaited<ReturnType<typeof createClient>>;

function invalid(error: z.ZodError): ActionResult<never> {
  return fail("Check the highlighted fields.", z.flattenError(error).fieldErrors as Record<string, string[]>);
}

function dbFailure(context: string, error: unknown): ActionResult<never> {
  console.error(`[pipeline] ${context}`, error);
  return fail("We couldn't save that. Please try again.");
}

function refresh(kind?: PipelineKind, id?: string) {
  for (const k of kind ? [kind] : (["employment", "freelance"] as const)) revalidatePath(KIND_META[k].base, "layout");
  if (id) for (const k of ["employment", "freelance"] as const) revalidatePath(`${KIND_META[k].base}/${id}`);
  revalidatePath("/overview");
  revalidatePath("/saved");
}

async function ownRecord(supabase: Db, userId: string, id: string) {
  if (!idSchema.safeParse(id).success) return null;
  const { data } = await supabase
    .from("applications")
    .select("id, kind, status, interview_details, applied_at, proposal_submitted_at")
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  return data as {
    id: string; kind: PipelineKind; status: string; interview_details: Interview[] | null; applied_at: string | null; proposal_submitted_at: string | null;
  } | null;
}

async function logEvent(supabase: Db, userId: string, applicationId: string, event_type: string, title: string, detail: string | null = null, occurred_at?: string) {
  const { error } = await supabase.from("application_events").insert({
    application_id: applicationId,
    user_id: userId,
    event_type,
    title,
    detail,
    origin: "manual",
    occurred_at: occurred_at ?? new Date().toISOString(),
  });
  if (error) console.error("[pipeline] event", error);
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export async function createRecord(
  kindInput: PipelineKind,
  input: unknown,
  links: { opportunityId?: string | null; savedId?: string | null; ai?: AiStart | null } = {},
): Promise<ActionResult> {
  const kind = kindSchema.safeParse(kindInput);
  if (!kind.success) return fail("Unknown pipeline.");
  const parsed = recordSchemas[kind.data].safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  const [{ count }, entitlements] = await Promise.all([
    supabase
      .from("applications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("status", "in", `(${[...new Set([...closedStatuses("employment"), ...closedStatuses("freelance")])].join(",")})`),
    getEntitlements(supabase, userId),
  ]);
  if (!withinLimit(entitlements.limits, "active_applications", count ?? 0)) {
    return fail(
      `You have ${count} active records, the most your ${entitlements.planCode} plan allows. Close or delete some to add more.`,
    );
  }

  const opportunityId = links.opportunityId && idSchema.safeParse(links.opportunityId).success ? links.opportunityId : null;
  const savedId = links.savedId && idSchema.safeParse(links.savedId).success ? links.savedId : null;

  const { data, error } = await supabase
    .from("applications")
    .insert({ ...parsed.data, kind: kind.data, user_id: userId, opportunity_id: opportunityId, saved_opportunity_id: savedId })
    .select("id")
    .single();
  if (error || !data) return dbFailure("create", error);

  await supabase.from("user_activity").insert({ user_id: userId, action: `${kind.data}.created`, entity_type: "application", entity_id: data.id });
  refresh(kind.data);
  redirect(`${KIND_META[kind.data].base}/${data.id}?created=1${links.ai ? `&ai=${links.ai}#ai` : ""}`);
}

export async function updateRecord(id: string, input: unknown): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");
  const parsed = recordSchemas[record.kind].safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { error } = await supabase.from("applications").update(parsed.data).eq("id", id).eq("user_id", userId);
  if (error) return dbFailure("update", error);
  refresh(record.kind, id);
  return { ok: true, message: "Saved." };
}

export async function setStatus(id: string, status: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");
  if (!isValidStatus(record.kind, status)) return fail("That status isn't available here.");
  if (record.status === status) return { ok: true };

  const patch: Record<string, unknown> = { status };
  // Record the date the first time something is marked applied / proposal sent.
  if (status === "applied" && !record.applied_at) patch.applied_at = new Date().toISOString();
  if (status === "proposal_submitted" && !record.proposal_submitted_at) patch.proposal_submitted_at = new Date().toISOString();
  const { error } = await supabase.from("applications").update(patch).eq("id", id).eq("user_id", userId);
  if (error) return dbFailure("status", error);
  refresh(record.kind, id);
  return { ok: true, message: `Moved to ${statusDef(record.kind, status).label}.` };
}

export async function bulkAction(kindInput: PipelineKind, input: unknown): Promise<ActionResult> {
  const kind = kindSchema.safeParse(kindInput);
  const parsed = bulkSchema.safeParse(input);
  if (!kind.success || !parsed.success) return fail("Select at least one record and an action.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { ids, action, status } = parsed.data;

  if (action === "status") {
    if (!status || !isValidStatus(kind.data, status)) return fail("Choose a status.");
    const { error } = await supabase.from("applications").update({ status }).in("id", ids).eq("user_id", userId).eq("kind", kind.data);
    if (error) return dbFailure("bulk status", error);
  } else {
    const { error } = await supabase
      .from("applications")
      .update({ deleted_at: new Date().toISOString() })
      .in("id", ids)
      .eq("user_id", userId)
      .eq("kind", kind.data);
    if (error) return dbFailure("bulk delete", error);
  }
  refresh(kind.data);
  return { ok: true, message: `${action === "delete" ? "Deleted" : "Updated"} ${ids.length} record${ids.length === 1 ? "" : "s"}.` };
}

export async function deleteRecord(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");
  const { error } = await supabase.from("applications").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId);
  if (error) return dbFailure("delete", error);
  refresh(record.kind);
  redirect(KIND_META[record.kind].base);
}

// ---------------------------------------------------------------------------
// Timeline, interviews, communications
// ---------------------------------------------------------------------------

export async function addEvent(id: string, input: unknown): Promise<ActionResult> {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");
  const title = parsed.data.title ?? parsed.data.event_type.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  const { error } = await supabase.from("application_events").insert({
    application_id: id,
    user_id: userId,
    event_type: parsed.data.event_type,
    title,
    detail: parsed.data.detail,
    occurred_at: parsed.data.occurred_at,
    origin: "manual",
  });
  if (error) return dbFailure("event", error);
  refresh(record.kind, id);
  return { ok: true, message: "Added to the timeline." };
}

export async function addInterview(id: string, input: unknown): Promise<ActionResult> {
  const parsed = interviewSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");

  const list = [...(record.interview_details ?? []), parsed.data].sort((a, b) => a.at.localeCompare(b.at)).slice(-30);
  const patch: Record<string, unknown> = { interview_details: list };
  if (record.kind === "employment" && ["saved", "preparing", "applied", "assessment"].includes(record.status)) patch.status = "interview";
  const { error } = await supabase.from("applications").update(patch).eq("id", id).eq("user_id", userId);
  if (error) return dbFailure("interview", error);
  const when = new Date(parsed.data.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  await logEvent(supabase, userId, id, "interview_scheduled", `${parsed.data.kind} scheduled`, `${when} UTC${parsed.data.location ? ` · ${parsed.data.location}` : ""}`);
  refresh(record.kind, id);
  return { ok: true, message: "Interview added." };
}

export async function removeInterview(id: string, at: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");
  const list = (record.interview_details ?? []).filter((iv) => iv.at !== at);
  const { error } = await supabase.from("applications").update({ interview_details: list }).eq("id", id).eq("user_id", userId);
  if (error) return dbFailure("remove interview", error);
  refresh(record.kind, id);
  return { ok: true, message: "Interview removed." };
}

export async function addCommunication(id: string, input: unknown): Promise<ActionResult> {
  const parsed = communicationSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const record = await ownRecord(supabase, userId, id);
  if (!record) return fail("That record no longer exists.");
  const { error } = await supabase.from("communication_records").insert({ ...parsed.data, application_id: id, user_id: userId, origin: "manual" });
  if (error) return dbFailure("communication", error);
  await logEvent(
    supabase,
    userId,
    id,
    parsed.data.direction === "inbound" ? "message_received" : "message_sent",
    parsed.data.direction === "inbound" ? `Message received${parsed.data.counterpart_name ? ` from ${parsed.data.counterpart_name}` : ""}` : `Message sent${parsed.data.counterpart_name ? ` to ${parsed.data.counterpart_name}` : ""}`,
    parsed.data.subject,
    parsed.data.occurred_at,
  );
  refresh(record.kind, id);
  return { ok: true, message: "Logged." };
}

export async function deleteCommunication(commId: string, recordId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(commId).success) return fail("That message no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("communication_records").delete().eq("id", commId).eq("user_id", userId);
  if (error) return dbFailure("delete communication", error);
  refresh(undefined, recordId);
  return { ok: true, message: "Removed." };
}

// ---------------------------------------------------------------------------
// Saved opportunities and collections
// ---------------------------------------------------------------------------

export async function createCollection(input: unknown): Promise<ActionResult> {
  const parsed = collectionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("opportunity_collections").insert({ ...parsed.data, user_id: userId });
  if (error?.code === "23505") return fail("You already have a collection with that name.", { name: ["Name already used"] });
  if (error) return dbFailure("collection", error);
  revalidatePath("/saved");
  return { ok: true, message: "Collection created." };
}

export async function deleteCollection(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That collection no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  // Saved items stay; they just leave the collection (FK is ON DELETE SET NULL).
  const { error } = await supabase.from("opportunity_collections").delete().eq("id", id).eq("user_id", userId);
  if (error) return dbFailure("delete collection", error);
  revalidatePath("/saved");
  return { ok: true, message: "Collection deleted. Its opportunities are still saved." };
}

export async function updateSaved(savedId: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(savedId).success) return fail("That saved opportunity no longer exists.");
  const parsed = savedUpdateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("saved_opportunities").update(parsed.data).eq("id", savedId).eq("user_id", userId);
  if (error) return dbFailure("update saved", error);
  revalidatePath("/saved");
  return { ok: true, message: "Saved." };
}

/** Creates an application or proposal from a saved/discovered opportunity. */
/** AI tools a job page can open straight away. */
export type AiStart = "cv_tailoring" | "cover_letter" | "interview_prep" | "proposal";
const AI_STARTS: AiStart[] = ["cv_tailoring", "cover_letter", "interview_prep", "proposal"];

export async function startFromOpportunity(kindInput: PipelineKind, opportunityId: string, savedId?: string | null, aiInput?: AiStart | null): Promise<ActionResult> {
  const ai = aiInput && AI_STARTS.includes(aiInput) ? aiInput : null;
  const kind = kindSchema.safeParse(kindInput);
  if (!kind.success || !idSchema.safeParse(opportunityId).success) return fail("That opportunity no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);

  const { data: existing } = await supabase
    .from("applications")
    .select("id")
    .eq("user_id", userId)
    .eq("opportunity_id", opportunityId)
    .is("deleted_at", null)
    .maybeSingle();
  if (existing) redirect(`${KIND_META[kind.data].base}/${existing.id}${ai ? `?ai=${ai}#ai` : ""}`);

  const { data: opp } = await supabase
    .from("opportunities")
    .select("title, organisation_name, apply_url, original_url, description, freelance_details(budget_min, budget_max, currency, payment_model, estimated_duration)")
    .eq("id", opportunityId)
    .maybeSingle();
  if (!opp) return fail("That opportunity no longer exists.");
  const f = (Array.isArray(opp.freelance_details) ? opp.freelance_details[0] : opp.freelance_details) as Record<string, unknown> | null;

  const base = {
    title: opp.title,
    organisation_name: opp.organisation_name ?? "",
    application_url: opp.apply_url ?? opp.original_url ?? "",
    custom_stage: "",
    contact_name: "",
    contact_email: "",
    notes: "",
    follow_up_at: "",
    outcome: "",
  };
  const input =
    kind.data === "employment"
      ? { ...base, status: "preparing", applied_at: "", salary_expectation: "", salary_currency: "", cover_letter: "" }
      : {
          ...base,
          status: "evaluating",
          description: (cleanDescription(opp.description) ?? "").slice(0, 20000),
          original_budget: f?.budget_max ? String(f.budget_max) : f?.budget_min ? String(f.budget_min) : "",
          proposed_budget: "",
          budget_currency: (f?.currency as string) ?? "",
          payment_model: (f?.payment_model as string) ?? "",
          estimated_duration: (f?.estimated_duration as string) ?? "",
          deliverables: "",
          proposal_content: "",
          proposal_url: "",
          proposal_submitted_at: "",
          actual_revenue: "",
        };
  return createRecord(kind.data, input, { opportunityId, savedId, ai });
}
