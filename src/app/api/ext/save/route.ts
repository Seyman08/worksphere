import { NextResponse, type NextRequest } from "next/server";
import { closedStatuses } from "@/lib/pipeline";
import { getEntitlements, withinLimit } from "@/lib/entitlements";
import { corsHeaders, extensionSaveSchema, toSubmitInput } from "@/lib/extension";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { submitOpportunitySchema } from "@/lib/validation/discovery";
import { authenticateExtension } from "@/server/extension/auth";
import { insertSubmittedOpportunity } from "@/server/opportunities/submit";

export const dynamic = "force-dynamic";

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

/** Saves the page the user is on (and optionally starts tracking it). */
export async function POST(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));
  const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers });
  const auth = await authenticateExtension(request);
  if (!auth) return reply({ error: "Not connected. Create a new code in Worksphere → Settings → Browser extension." }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > 200_000) return reply({ error: "That page is too large to save." }, 413);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Invalid request." }, 400);
  }
  const parsed = extensionSaveSchema.safeParse(body);
  if (!parsed.success) return reply({ error: parsed.error.issues[0]?.message ?? "Check the details." }, 400);
  const values = submitOpportunitySchema.safeParse(toSubmitInput(parsed.data));
  if (!values.success) return reply({ error: values.error.issues[0]?.message ?? "Check the details." }, 400);

  const db = createAdminClient();
  const { userId } = auth;
  const base = publicEnv.siteUrl.replace(/\/$/, "");
  const entitlements = await getEntitlements(db, userId);

  // Already in Worksphere (from a job board we fetch, or saved before)? Use that.
  const url = parsed.data.url;
  const lookup = (column: "original_url" | "apply_url") =>
    db.from("opportunities").select("id, is_user_submitted, submitted_by").eq(column, url).eq("status", "active").limit(5);
  const [{ data: byOriginal }, { data: byApply }] = await Promise.all([lookup("original_url"), lookup("apply_url")]);
  const existing = [...(byOriginal ?? []), ...(byApply ?? [])].find((m) => !m.is_user_submitted || m.submitted_by === userId);

  let opportunityId: string;
  let created = false;
  if (existing) {
    opportunityId = existing.id as string;
    const { data: saved } = await db.from("saved_opportunities").select("id").eq("user_id", userId).eq("opportunity_id", opportunityId).maybeSingle();
    if (!saved) {
      const { count } = await db.from("saved_opportunities").select("id", { count: "exact", head: true }).eq("user_id", userId);
      if (!withinLimit(entitlements.limits, "saved_opportunities", count ?? 0)) return reply({ error: "You've reached your plan's limit for saved opportunities." }, 403);
      await db.from("saved_opportunities").insert({ user_id: userId, opportunity_id: opportunityId });
    }
  } else {
    const { count } = await db.from("saved_opportunities").select("id", { count: "exact", head: true }).eq("user_id", userId);
    if (!withinLimit(entitlements.limits, "saved_opportunities", count ?? 0)) return reply({ error: "You've reached your plan's limit for saved opportunities." }, 403);
    const result = await insertSubmittedOpportunity(db, userId, values.data);
    if ("error" in result) {
      console.error("[ext/save]", result.error);
      return reply({ error: "We couldn't save that. Please try again." }, 500);
    }
    opportunityId = result.id;
    created = true;
  }

  let trackedUrl: string | null = null;
  if (parsed.data.track) {
    const kind = values.data.category === "freelance" || values.data.category === "gig" ? "freelance" : "employment";
    const { data: already } = await db.from("applications").select("id").eq("user_id", userId).eq("opportunity_id", opportunityId).is("deleted_at", null).maybeSingle();
    let recordId = (already?.id as string | undefined) ?? null;
    if (!recordId) {
      const closed = [...new Set([...closedStatuses("employment"), ...closedStatuses("freelance")])];
      const { count } = await db.from("applications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null).not("status", "in", `(${closed.join(",")})`);
      if (!withinLimit(entitlements.limits, "active_applications", count ?? 0)) {
        return reply({ ok: true, opportunityUrl: `${base}/discover/${opportunityId}`, created, warning: "Saved, but not tracked: you've reached your plan's limit for active applications." });
      }
      const { data: saved } = await db.from("saved_opportunities").select("id").eq("user_id", userId).eq("opportunity_id", opportunityId).maybeSingle();
      const { data: rec } = await db
        .from("applications")
        .insert({
          user_id: userId, kind, opportunity_id: opportunityId, saved_opportunity_id: saved?.id ?? null,
          title: values.data.title, organisation_name: values.data.organisation_name, application_url: url,
          status: kind === "employment" ? "preparing" : "evaluating",
        })
        .select("id")
        .single();
      recordId = (rec?.id as string | undefined) ?? null;
    }
    if (recordId) trackedUrl = `${base}/${kind === "freelance" ? "freelance" : "applications"}/${recordId}`;
  }
  await db.from("user_activity").insert({ user_id: userId, action: "extension.saved", entity_type: "opportunity", entity_id: opportunityId });
  return reply({ ok: true, created, opportunityUrl: `${base}/discover/${opportunityId}`, trackedUrl });
}
