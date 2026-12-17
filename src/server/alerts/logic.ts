/** Pure job-alert helpers (kept separate so they can be tested). */

export type AlertListing = {
  id: string;
  title: string;
  organisation_name: string | null;
  location_text?: string | null;
  discovered_at: string;
  is_user_submitted?: boolean;
  submitted_by?: string | null;
};

const HOUR = 3_600_000;

/** Instant alerts run every time; daily ones once ~a day; weekly ones on Mondays. */
export function isDue(frequency: "instant" | "daily" | "weekly", lastChecked: string | null, now: Date): boolean {
  if (!lastChecked) return true;
  const since = now.getTime() - Date.parse(lastChecked);
  if (frequency === "instant") return true;
  if (frequency === "daily") return since >= 20 * HOUR;
  return now.getUTCDay() === 1 && since >= 6 * 24 * HOUR;
}

/**
 * Listings found since the last check that this user may see: other people's
 * private submissions are never included.
 */
export function freshForUser(rows: AlertListing[], userId: string, since: string): AlertListing[] {
  const t = Date.parse(since);
  return rows.filter((r) => Date.parse(r.discovered_at) > t && (!r.is_user_submitted || r.submitted_by === userId));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function alertEmail(name: string | null, alertName: string, listings: AlertListing[], base: string, link: string) {
  const top = listings.slice(0, 10);
  const subject = `${listings.length} new listing${listings.length === 1 ? "" : "s"} for “${alertName}”`;
  const line = (l: AlertListing) => [l.title, l.organisation_name, l.location_text].filter(Boolean).join(" · ");
  const text = [
    `Hi${name ? ` ${name}` : ""},`,
    "",
    `New on Worksphere for your alert “${alertName}”:`,
    ...top.map((l) => `- ${line(l)}\n  ${base}/discover/${l.id}`),
    listings.length > top.length ? `…and ${listings.length - top.length} more: ${base}${link}` : "",
    "",
    `Manage alerts: ${base}/alerts`,
  ].join("\n");
  const html = `<p>Hi${name ? ` ${esc(name)}` : ""},</p><p>New on Worksphere for your alert <strong>${esc(alertName)}</strong>:</p><ul>${top
    .map((l) => `<li><a href="${esc(`${base}/discover/${l.id}`)}">${esc(l.title)}</a>${l.organisation_name ? ` · ${esc(l.organisation_name)}` : ""}${l.location_text ? ` · ${esc(l.location_text)}` : ""}</li>`)
    .join("")}</ul>${listings.length > top.length ? `<p><a href="${esc(base + link)}">See all ${listings.length}</a></p>` : ""}<p><a href="${esc(base)}/alerts">Manage alerts</a></p>`;
  return { subject, text, html };
}
