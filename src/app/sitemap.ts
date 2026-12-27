import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";

export const revalidate = 21600;

/** Open public jobs (newest 10,000), so search engines can find them. Himalayas jobs are left out, as its terms ask. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = publicEnv.siteUrl;
  const out: MetadataRoute.Sitemap = [{ url: `${base}/`, changeFrequency: "daily", priority: 1 }, { url: `${base}/jobs`, changeFrequency: "hourly", priority: 0.9 }, { url: `${base}/employers`, changeFrequency: "monthly", priority: 0.6 }, { url: `${base}/pricing`, changeFrequency: "monthly", priority: 0.5 }, ...["country=NG", "country=GB", "where=africa", "work=remote"].map((w) => ({ url: `${base}/jobs?${w}`, changeFrequency: "hourly" as const, priority: 0.8 }))];
  try {
    const admin = createAdminClient();
    const { data: hidden } = await admin.from("opportunity_sources").select("id").in("key", ["himalayas", "user_submitted"]);
    const skip = (hidden ?? []).map((s) => s.id as string);
    for (let page = 0; page < 10; page++) {
      let q = admin
        .from("opportunities")
        .select("id, discovered_at, updated_at")
        .eq("status", "active")
        .eq("is_user_submitted", false)
        .gt("open_proof_until", new Date().toISOString())
        .order("discovered_at", { ascending: false })
        .range(page * 1000, page * 1000 + 999);
      if (skip.length) q = q.not("primary_source_id", "in", `(${skip.join(",")})`);
      const { data, error } = await q;
      if (error || !data?.length) break;
      for (const r of data) out.push({ url: `${base}/jobs/${r.id}`, lastModified: (r.updated_at ?? r.discovered_at) as string, changeFrequency: "daily", priority: 0.7 });
      if (data.length < 1000) break;
    }
  } catch (e) {
    console.error("[sitemap]", e);
  }
  return out;
}
