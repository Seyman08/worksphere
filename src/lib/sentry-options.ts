/**
 * Shared Sentry settings. Error alerts only: no performance tracing or session
 * replays (they'd use up the free plan), and no personal data such as IP
 * addresses or cookies. With no NEXT_PUBLIC_SENTRY_DSN set, Sentry stays off.
 */
export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: 0,
  sendDefaultPii: false,
};
