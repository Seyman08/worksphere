"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/**
 * Last-resort screen if the whole app fails to start in the browser, so
 * nobody is ever left looking at a blank page.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#eef3ff", color: "#12193a" }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div style={{ maxWidth: 360 }}>
            <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Worksphere didn&apos;t load</h1>
            <p style={{ margin: "0 0 20px", lineHeight: 1.5 }}>Something stopped the app from opening. Try again, and if it keeps happening, close the app fully and reopen it.</p>
            <button
              type="button"
              onClick={() => {
                reset();
                window.location.reload();
              }}
              style={{ border: 0, borderRadius: 999, padding: "12px 22px", fontWeight: 800, fontSize: 16, background: "#12193a", color: "#fff" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
