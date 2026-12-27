"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/server";

const idSchema = z.uuid();

async function admin() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) return null;
  return { user, db: createAdminClient() };
}

async function audit(db: ReturnType<typeof createAdminClient>, actor: string, action: string, entityType: string, entityId: string, metadata: Record<string, unknown> = {}) {
  await db.from("audit_logs").insert({ actor_id: actor, action, entity_type: entityType, entity_id: entityId, metadata });
}

/** Sets a plan by hand (support, testing). Refused for people paying through Stripe. */
export async function setUserPlan(userId: string, planCode: string): Promise<ActionResult> {
  const ctx = await admin();
  if (!ctx) return fail("Not allowed.");
  if (!idSchema.safeParse(userId).success || !["free", "pro", "premium"].includes(planCode)) return fail("Choose a plan.");
  const { data: sub } = await ctx.db.from("subscriptions").select("provider, provider_subscription_id").eq("user_id", userId).maybeSingle();
  if (sub?.provider === "stripe" && sub.provider_subscription_id) return fail("This person pays through Stripe. Change their plan in the Stripe dashboard instead.");
  const { data: plan } = await ctx.db.from("subscription_plans").select("id").eq("code", planCode).single();
  const { error } = await ctx.db
    .from("subscriptions")
    .update({ plan_id: plan!.id, status: "active", provider: planCode === "free" ? null : "manual", billing_interval: null, current_period_end: null, cancel_at_period_end: false })
    .eq("user_id", userId);
  if (error) return fail("We couldn't change the plan.");
  await audit(ctx.db, ctx.user.id, "admin.plan_changed", "user", userId, { plan: planCode });
  revalidatePath("/admin/users");
  return { ok: true, message: `Plan set to ${planCode}.` };
}

export async function setAdminRole(userId: string, makeAdmin: boolean): Promise<ActionResult> {
  const ctx = await admin();
  if (!ctx) return fail("Not allowed.");
  if (!idSchema.safeParse(userId).success) return fail("Unknown user.");
  if (userId === ctx.user.id && !makeAdmin) return fail("You can't remove your own admin access.");
  const { error } = makeAdmin
    ? await ctx.db.from("user_roles").upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true })
    : await ctx.db.from("user_roles").delete().eq("user_id", userId).eq("role", "admin");
  if (error) return fail("We couldn't change the role.");
  await audit(ctx.db, ctx.user.id, makeAdmin ? "admin.role_granted" : "admin.role_revoked", "user", userId, { role: "admin" });
  revalidatePath("/admin/users");
  return { ok: true, message: makeAdmin ? "Admin access granted." : "Admin access removed." };
}

const resolveSchema = z.object({ action: z.enum(["dismiss", "remove_listing", "actioned"]), note: z.string().trim().max(1000).optional() });

export async function resolveReport(reportId: string, input: unknown): Promise<ActionResult> {
  const ctx = await admin();
  if (!ctx) return fail("Not allowed.");
  const parsed = resolveSchema.safeParse(input);
  if (!idSchema.safeParse(reportId).success || !parsed.success) return fail("Choose what to do.");
  const { data: report } = await ctx.db.from("opportunity_reports").select("opportunity_id").eq("id", reportId).maybeSingle();
  if (!report) return fail("That report no longer exists.");
  const status = parsed.data.action === "dismiss" ? "dismissed" : "actioned";
  if (parsed.data.action === "remove_listing") {
    await ctx.db.from("opportunities").update({ status: "removed" }).eq("id", report.opportunity_id);
    // Every open report on the same listing is resolved by the removal.
    await ctx.db
      .from("opportunity_reports")
      .update({ status: "actioned", resolved_by: ctx.user.id, resolved_at: new Date().toISOString(), resolution_note: parsed.data.note ?? "Listing removed" })
      .eq("opportunity_id", report.opportunity_id)
      .in("status", ["open", "reviewing"]);
  } else {
    await ctx.db.from("opportunity_reports").update({ status, resolved_by: ctx.user.id, resolved_at: new Date().toISOString(), resolution_note: parsed.data.note ?? null }).eq("id", reportId);
  }
  await audit(ctx.db, ctx.user.id, `admin.report_${parsed.data.action}`, "opportunity", report.opportunity_id as string, { report: reportId, note: parsed.data.note });
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  return { ok: true, message: parsed.data.action === "remove_listing" ? "Listing removed." : "Report closed." };
}

const sourceSchema = z.object({ status: z.enum(["active", "disabled"]), config: z.string().max(50_000) });

export async function updateSource(sourceId: string, input: unknown): Promise<ActionResult> {
  const ctx = await admin();
  if (!ctx) return fail("Not allowed.");
  const parsed = sourceSchema.safeParse(input);
  if (!idSchema.safeParse(sourceId).success || !parsed.success) return fail("Check the form.");
  let config: unknown;
  try {
    config = JSON.parse(parsed.data.config || "{}");
  } catch {
    return fail("The settings aren't valid JSON.");
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) return fail("The settings must be a JSON object.");
  const { data: perm } = await ctx.db.from("source_permissions").select("last_reviewed_at").eq("source_id", sourceId).maybeSingle();
  if (parsed.data.status === "active" && !perm?.last_reviewed_at) return fail("This source has no completed permissions review, so it can't be switched on.");
  const { error } = await ctx.db.from("opportunity_sources").update({ status: parsed.data.status, config }).eq("id", sourceId);
  if (error) return fail("We couldn't save the source.");
  await audit(ctx.db, ctx.user.id, "admin.source_updated", "opportunity_source", sourceId, { status: parsed.data.status });
  revalidatePath("/admin/sources");
  return { ok: true, message: "Saved. Changes apply from the next fetch." };
}

/** Hides (or shows again) a set of shared interview questions. Hidden ones never appear to members. */
export async function setQuestionsHidden(reportId: string, hidden: boolean): Promise<ActionResult> {
  const ctx = await admin();
  if (!ctx) return fail("Not allowed.");
  if (!idSchema.safeParse(reportId).success) return fail("That entry no longer exists.");
  const { error } = await ctx.db.from("interview_reports").update({ hidden }).eq("id", reportId);
  if (error) return fail("We couldn't change that.");
  await audit(ctx.db, ctx.user.id, hidden ? "admin.questions_hidden" : "admin.questions_shown", "interview_report", reportId);
  revalidatePath("/admin/shared");
  return { ok: true, message: hidden ? "Hidden from members." : "Showing again." };
}

/** Removes a shared salary that's clearly wrong or fake. */
export async function removeSalaryReport(reportId: string): Promise<ActionResult> {
  const ctx = await admin();
  if (!ctx) return fail("Not allowed.");
  if (!idSchema.safeParse(reportId).success) return fail("That entry no longer exists.");
  const { error } = await ctx.db.from("salary_reports").delete().eq("id", reportId);
  if (error) return fail("We couldn't remove that.");
  await audit(ctx.db, ctx.user.id, "admin.salary_removed", "salary_report", reportId);
  revalidatePath("/admin/shared");
  return { ok: true, message: "Removed." };
}
