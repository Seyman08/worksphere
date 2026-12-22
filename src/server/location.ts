import "server-only";
import { headers } from "next/headers";
import { currencyForCountry, type Currency } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the visitor is, from the country their connection comes from (Vercel
 * adds this). Falls back to the country on their profile, then to none.
 */
export async function visitorCountry(userId?: string | null): Promise<string | null> {
  const h = await headers();
  const fromIp = h.get("x-vercel-ip-country")?.trim().toUpperCase();
  if (fromIp && /^[A-Z]{2}$/.test(fromIp)) return fromIp;
  if (userId) {
    const supabase = await createClient();
    const { data } = await supabase.from("candidate_profiles").select("country").eq("user_id", userId).maybeSingle();
    if (data?.country) return String(data.country).toUpperCase();
  }
  return null;
}

export async function visitorCurrency(userId?: string | null): Promise<Currency> {
  return currencyForCountry(await visitorCountry(userId));
}
