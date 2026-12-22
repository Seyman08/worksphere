/**
 * Environment access. Public values are inlined at build time by Next.js, so
 * each one is read with a literal `process.env.NAME` expression.
 */

/** Accepts the URL with a stray trailing slash or /rest/v1 path and cleans it. */
export function normaliseSupabaseUrl(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/\/+$/, "").replace(/\/(rest|auth)\/v1$/, "");
}

/**
 * The site's public address: NEXT_PUBLIC_SITE_URL if set, else the
 * production address Vercel provides, else localhost (only when running on
 * your own computer). Links in emails and Telegram messages use this.
 */
function siteUrlFromEnv(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL)?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

export const publicEnv = {
  siteUrl: siteUrlFromEnv(),
  supabaseUrl: normaliseSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
  googleAuthEnabled: process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true",
} as const;

export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);
}

/** Server-only secrets. Importing this from a client component is a bug. */
export function serverEnv() {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() must not be called in the browser");
  }
  return {
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  };
}

export class NotConfiguredError extends Error {
  constructor(public readonly feature: string, public readonly missing: string[]) {
    super(`${feature} is not configured. Missing: ${missing.join(", ")}`);
    this.name = "NotConfiguredError";
  }
}
