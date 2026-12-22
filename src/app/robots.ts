import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

/** Public pages (home, jobs, companies) can be indexed; the private app can't. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/jobs/", "/companies/"], disallow: ["/api/", "/overview", "/discover", "/applications", "/settings", "/profile", "/admin", "/join/", "/auth/"] }],
    sitemap: `${publicEnv.siteUrl}/sitemap.xml`,
  };
}
