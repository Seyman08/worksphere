import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry-options";

/** Starts error alerts on the server (Node and edge). */
export function register() {
  Sentry.init(sentryOptions);
}

/** Errors thrown while rendering pages, in server actions and in API routes. */
export const onRequestError = Sentry.captureRequestError;
