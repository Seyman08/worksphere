"use server";

import { TOO_FAST, allow, clientIp } from "@/server/rate-limit";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authErrorMessage, fail, type ActionResult } from "@/lib/action-result";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { REF_COOKIE, validRef } from "@/server/referrals/claim";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  safeNextPath,
  signInSchema,
  signUpSchema,
} from "@/lib/validation/auth";

async function siteUrl(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL) return publicEnv.siteUrl;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : publicEnv.siteUrl;
}

async function inviteCode(): Promise<{ ref?: string }> {
  const c = (await cookies()).get(REF_COOKIE)?.value;
  return validRef(c) ? { ref: c } : {};
}

export async function signUp(input: unknown): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  if (!(await allow("auth", await clientIp()))) return fail(TOO_FAST);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Who invited them (from a friend's link), kept until they confirm.
      data: { full_name: parsed.data.fullName, ...(await inviteCode()) },
      emailRedirectTo: `${await siteUrl()}/auth/confirm?next=/onboarding`,
    },
  });
  if (error) return fail(authErrorMessage(error));

  // Supabase returns a user with no identities when the email is already
  // registered (to avoid account enumeration). We show the same screen.
  if (data.session) redirect("/onboarding");
  redirect(`/verify-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function signIn(input: unknown, next?: string): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return fail(authErrorMessage(error));
  redirect(safeNextPath(next));
}

export async function signInWithGoogle(next?: string): Promise<ActionResult> {
  if (!publicEnv.googleAuthEnabled) return fail("Google sign-in isn't set up on this site yet.");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await siteUrl()}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}` },
  });
  if (error || !data.url) return fail(error ? authErrorMessage(error) : "Couldn't start Google sign-in.");
  redirect(data.url);
}

export async function requestPasswordReset(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  if (!(await allow("auth", await clientIp()))) return fail(TOO_FAST);

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/reset-password`,
  });
  // Rate limits are the only error worth surfacing; anything else gets the
  // same neutral message so the form can't be used to discover accounts.
  if (error && (error.status === 429 || error.code?.startsWith("over_"))) return fail(authErrorMessage(error));
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(input: unknown): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Your reset link has expired. Request a new one.");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(authErrorMessage(error));
  return { ok: true, message: "Password updated." };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
