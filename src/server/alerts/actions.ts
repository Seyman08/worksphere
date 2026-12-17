"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getEntitlements, withinLimit } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { savedSearchSchema, savedSearchUpdateSchema } from "@/lib/validation/alerts";

const idSchema = z.uuid();
const EXPIRED = "Your session has expired. Please sign in again.";

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

export async function createSavedSearch(input: unknown): Promise<ActionResult> {
  const parsed = savedSearchSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const [entitlements, { count }] = await Promise.all([
    getEntitlements(supabase, userId),
    supabase.from("saved_searches").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (!withinLimit(entitlements.limits, "job_alerts", count ?? 0)) {
    return fail(`Your plan allows ${entitlements.limits.job_alerts ?? 0} job alerts. Delete one or upgrade for more.`);
  }
  // Start from now, so the first alert is about genuinely new listings.
  const { error } = await supabase.from("saved_searches").insert({ ...parsed.data, user_id: userId, last_checked_at: new Date().toISOString() });
  if (error) {
    console.error("[alerts] create", error);
    return fail("We couldn't save that alert. Please try again.");
  }
  revalidatePath("/alerts");
  return { ok: true, message: "Alert saved. We'll tell you about new listings that match." };
}

export async function updateSavedSearch(id: string, input: unknown): Promise<ActionResult> {
  const parsed = savedSearchUpdateSchema.safeParse(input);
  if (!idSchema.safeParse(id).success || !parsed.success) return fail("Check the form.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  const { error } = await supabase.from("saved_searches").update(parsed.data).eq("id", id).eq("user_id", userId);
  if (error) return fail("We couldn't save that. Please try again.");
  revalidatePath("/alerts");
  return { ok: true, message: "Saved." };
}

export async function deleteSavedSearch(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("That alert no longer exists.");
  const { supabase, userId } = await session();
  if (!userId) return fail(EXPIRED);
  await supabase.from("saved_searches").delete().eq("id", id).eq("user_id", userId);
  revalidatePath("/alerts");
  return { ok: true, message: "Alert deleted." };
}
