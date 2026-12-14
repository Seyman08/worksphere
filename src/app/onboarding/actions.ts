"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/validation/onboarding";

function devDetail(message: string, error: { message?: string; code?: string }) {
  return process.env.NODE_ENV === "production" ? message : `${message} (${error.code ?? ""} ${error.message ?? ""})`;
}

export async function completeOnboarding(input: unknown): Promise<ActionResult> {
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Your session has expired. Please sign in again.");
  const v = parsed.data;

  const { error: profileError } = await supabase
    .from("candidate_profiles")
    .update({
      headline: v.headline || null,
      preferred_titles: v.preferredTitles,
      country: v.country || null,
      city: v.city || null,
      preferred_arrangements: v.arrangements,
    })
    .eq("user_id", auth.user.id);
  if (profileError) {
    console.error("[onboarding] profile update failed", profileError);
    return fail(devDetail("We couldn't save your profile. Please try again.", profileError));
  }

  const { error: userError } = await supabase
    .from("users")
    .update({ full_name: v.fullName, primary_mode: v.primaryMode, onboarding_completed_at: new Date().toISOString() })
    .eq("id", auth.user.id);
  if (userError) {
    console.error("[onboarding] user update failed", userError);
    return fail(devDetail("We couldn't save your preferences. Please try again.", userError));
  }

  await supabase.from("user_activity").insert({ user_id: auth.user.id, action: "onboarding.completed" });
  redirect("/overview");
}
