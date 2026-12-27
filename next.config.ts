import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Link-preview images read the Nunito font files at run time.
  outputFileTracingIncludes: { "/opengraph-image": ["./src/assets/fonts/*"], "/jobs/[id]/opengraph-image": ["./src/assets/fonts/*"] },
  // Don't echo server action arguments (passwords, personal data) into the dev terminal.
  logging: { serverFunctions: false },
  // Photos and documents are uploaded through server actions (limits enforced again in code).
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must always be fresh, and may control the whole site.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
