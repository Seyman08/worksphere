const PERIOD_SHORT: Record<string, string> = { hour: "/hr", day: "/day", week: "/wk", month: "/mo", year: "/yr", project: " per project" };

function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0, notation: n >= 100_000 ? "compact" : "standard" }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString("en-GB")}`;
  }
}

/** "£50k–£70k/yr", "From $90/hr", or null when the listing gives no pay. */
export function formatPay(min: number | null | undefined, max: number | null | undefined, currency: string | null | undefined, period?: string | null): string | null {
  if (!currency || (!min && !max)) return null;
  const suffix = period ? (PERIOD_SHORT[period] ?? "") : "";
  if (min && max && min !== max) return `${money(min, currency)}–${money(max, currency)}${suffix}`;
  if (min && !max) return `From ${money(min, currency)}${suffix}`;
  if (!min && max) return `Up to ${money(max, currency)}${suffix}`;
  return `${money((min ?? max)!, currency)}${suffix}`;
}

export function relativeDate(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (Number.isNaN(days)) return null;
  if (days < 0) return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} week${days < 14 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Freshness from the publish date (or discovery date when unknown). */
export function freshness(published: string | null | undefined, discovered: string, now = Date.now()): { label: string; tone: "new" | "fresh" | "ageing" | "stale" } {
  const days = (now - Date.parse(published ?? discovered)) / 86_400_000;
  if (days < 2) return { label: "New", tone: "new" };
  if (days < 14) return { label: "Recent", tone: "fresh" };
  if (days < 30) return { label: "Over 2 weeks old", tone: "ageing" };
  return { label: "Over a month old, may be filled", tone: "stale" };
}

export function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}
