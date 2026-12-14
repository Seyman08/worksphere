import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { WorkMode } from "@/lib/validation/onboarding";

export type AppUser = {
  id: string;
  email: string;
  fullName: string | null;
  primaryMode: WorkMode | null;
  onboardingCompleted: boolean;
  isAdmin: boolean;
  planCode: string;
};

/**
 * Returns the signed-in user, verified with the Auth server (getUser, not
 * getSession, so a forged cookie cannot pass). Cached per request.
 */
export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const [{ data: row }, { data: roles }, { data: sub }] = await Promise.all([
    supabase.from("users").select("email, full_name, primary_mode, onboarding_completed_at").eq("id", auth.user.id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", auth.user.id),
    supabase.from("subscriptions").select("status, subscription_plans(code)").eq("user_id", auth.user.id).maybeSingle(),
  ]);

  const plan = (sub?.subscription_plans ?? null) as { code: string } | { code: string }[] | null;
  const planCode = Array.isArray(plan) ? plan[0]?.code : plan?.code;

  return {
    id: auth.user.id,
    email: row?.email ?? auth.user.email ?? "",
    fullName: row?.full_name ?? null,
    primaryMode: (row?.primary_mode as WorkMode | null) ?? null,
    onboardingCompleted: Boolean(row?.onboarding_completed_at),
    isAdmin: (roles ?? []).some((r) => r.role === "admin"),
    planCode: sub && ["active", "trialing", "past_due"].includes(sub.status) ? planCode ?? "free" : "free",
  };
});

export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireOnboardedUser(): Promise<AppUser> {
  const user = await requireUser();
  if (!user.onboardingCompleted) redirect("/onboarding");
  return user;
}
