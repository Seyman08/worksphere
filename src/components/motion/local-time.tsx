"use client";

import { useEffect, useState } from "react";

type Style = "datetime" | "short";
const OPTIONS: Record<Style, Intl.DateTimeFormatOptions> = {
  datetime: { dateStyle: "medium", timeStyle: "short" },
  short: { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
};
const fmt = (iso: string, style: Style, timeZone?: string) => new Date(iso).toLocaleString("en-GB", { ...OPTIONS[style], timeZone });

/**
 * Shows a time in the viewer's own time zone. The server only knows UTC, so
 * the first paint uses UTC and the browser swaps in local time straight away
 * (this also keeps server and browser in agreement).
 */
export function LocalTime({ iso, style = "datetime" }: { iso: string; style?: Style }) {
  const [text, setText] = useState(() => fmt(iso, style, "UTC"));
  useEffect(() => {
    const frame = requestAnimationFrame(() => setText(fmt(iso, style)));
    return () => cancelAnimationFrame(frame);
  }, [iso, style]);
  return <time dateTime={iso} suppressHydrationWarning>{text}</time>;
}
