import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Limits against abuse. Each rule: how many times in how many seconds.
 * Generous for real people, tight enough that one person or a bot can't use
 * up the AI allowance or flood the database.
 */
export const LIMITS = {
  /** AI drafts (tailored CV, cover letter, prep). */
  ai: { limit: 15, seconds: 600 },
  /** Filling a profile from a CV. */
  cvImport: { limit: 8, seconds: 3600 },
  /** Starting a mock interview. */
  interviewStart: { limit: 6, seconds: 3600 },
  /** Answers in mock interviews. */
  interviewTurn: { limit: 40, seconds: 600 },
  /** Sharing salaries, questions, referral offers. */
  share: { limit: 15, seconds: 86400 },
  /** Reports of jobs. */
  report: { limit: 20, seconds: 86400 },
  /** Public searches, per IP address. */
  search: { limit: 60, seconds: 300 },
  /** Sign-ups and password resets, per IP address. */
  auth: { limit: 10, seconds: 3600 },
} as const;

export type LimitName = keyof typeof LIMITS;

export const TOO_FAST = "You're going a bit fast. Please wait a few minutes and try again.";

/** The visitor's IP address, as Vercel passes it on. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/**
 * Counts one use of `name` for `who` (a user id or IP). True while within the
 * limit. If the check itself fails, it lets the request through: a limit must
 * never lock real people out.
 */
export async function allow(name: LimitName, who: string): Promise<boolean> {
  const rule = LIMITS[name];
  try {
    const { data, error } = await createAdminClient().rpc("take_rate_limit", { p_key: `${name}:${who}`, p_limit: rule.limit, p_window_seconds: rule.seconds });
    if (error) return true;
    return data !== false;
  } catch {
    return true;
  }
}
