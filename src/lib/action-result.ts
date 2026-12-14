export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export function fail(error: string, fieldErrors?: Record<string, string[]>): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}

/** Maps Supabase Auth errors to messages that are safe and useful to show. */
export function authErrorMessage(error: { message?: string; code?: string; status?: number }): string {
  // Full detail goes to the server log only; users get a safe message.
  console.error("[auth]", { code: error.code, status: error.status, message: error.message });
  const code = error.code ?? "";
  if (code === "invalid_credentials") return "That email and password don't match.";
  if (code === "email_not_confirmed") return "Confirm your email first. Check your inbox for the link.";
  if (code === "user_already_exists" || code === "email_exists") return "An account with this email already exists.";
  if (code === "weak_password") return "Choose a stronger password.";
  if (code === "same_password") return "Your new password must be different from the old one.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || error.status === 429)
    return "Too many attempts. Please wait a few minutes and try again.";
  if (code === "unexpected_failure" && error.message?.includes("Database error"))
    return "We couldn't finish creating your account. Please try again in a moment.";
  if (process.env.NODE_ENV !== "production" && error.message) return `Something went wrong: ${error.message}`;
  return "Something went wrong. Please try again.";
}
