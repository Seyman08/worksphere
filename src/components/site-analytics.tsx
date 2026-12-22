"use client";

import { Analytics } from "@vercel/analytics/next";

/**
 * Vercel's page-view counts (no cookies, no personal data). The part after "?"
 * is dropped so search words and invite codes never leave the app.
 */
export function SiteAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: event.url.split("?")[0] ?? event.url })} />;
}
