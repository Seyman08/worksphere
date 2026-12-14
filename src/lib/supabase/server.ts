import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NotConfiguredError, isSupabaseConfigured, publicEnv, serverEnv } from "@/lib/env";

/** Supabase client acting as the signed-in user (RLS applies). */
export async function createClient() {
  // Read cookies first: this marks the route as dynamic, so pages that need a
  // signed-in user are rendered per request rather than at build time.
  const cookieStore = await cookies();
  if (!isSupabaseConfigured()) {
    throw new NotConfiguredError("Supabase", ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]);
  }
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

/**
 * Privileged client that bypasses RLS. Only for trusted server code paths
 * (account deletion, ingestion, webhooks), never with user-supplied filters.
 */
export function createAdminClient() {
  const { supabaseServiceRoleKey } = serverEnv();
  if (!isSupabaseConfigured() || !supabaseServiceRoleKey) {
    throw new NotConfiguredError("Supabase admin access", ["SUPABASE_SERVICE_ROLE_KEY"]);
  }
  return createSupabaseClient(publicEnv.supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
