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

/** Words that don't say what the job is. */
const FILLER = new Set(["and", "or", "the", "a", "an", "of", "for", "in", "at", "to", "with", "job", "jobs", "role", "roles", "remote", "work", "position", "vacancy", "opening"]);
/** Job words that mean the same thing in a title. */
const SAME_JOB: string[][] = [["develop", "engine", "dev", "programm", "coder"], ["design"], ["manag", "lead", "head"], ["market"], ["writ", "copywrit", "content"]];

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9+#]+/g, " ").split(" ").filter(Boolean);
/** A rough root, so "developer" finds "development" and "engineer" finds "engineering". */
const root = (w: string) => (w.length <= 4 ? w : w.slice(0, Math.max(4, w.length - 3)));

/**
 * The job an alert is for: the search words, or, when the alert was saved
 * without any (a name typed over an empty search), its name. Null means the
 * alert really is for everything.
 */
export function alertKeywords(name: string, q: string | null | undefined, describedAs: string): string | null {
  const fromQuery = (q ?? "").trim();
  if (fromQuery) return fromQuery;
  const n = name.trim();
  if (!n || n === describedAs || n === "All listings") return null;
  return n;
}

/**
 * Does the job's title say it's this job? Every word of the alert has to be in
 * the title ("WordPress Developer" needs "WordPress" and a developer word), so
 * a listing that only mentions WordPress somewhere in its text doesn't count.
 */
export function titleFits(title: string, keywords: string): boolean {
  const want = words(keywords).filter((w) => !FILLER.has(w));
  if (!want.length) return true;
  const have = words(title);
  return want.every((w) => {
    const r = root(w);
    const group = SAME_JOB.find((g) => g.some((x) => r.startsWith(x) || x.startsWith(r)));
    const roots = group ?? [r];
    return have.some((h) => roots.some((x) => (x.length <= 4 && !group ? h === x : h.startsWith(x))));
  });
}

/** The alert's message, including on a day with none ("0 today, we'll check again tomorrow"). */
export function alertMessage(label: string, count: number, totalNew: number | null, frequency: "instant" | "daily" | "weekly") {
  const when = frequency === "weekly" ? "this week" : "today";
  const next = frequency === "weekly" ? "next Monday" : "tomorrow";
  const all = totalNew && totalNew > 0 ? `Worksphere found ${totalNew.toLocaleString("en-GB")} new job${totalNew === 1 ? "" : "s"} in total ${when}` : null;
  if (count > 0)
    return {
      title: `${count} new ${label} job${count === 1 ? "" : "s"} ${when}`,
      intro: all ? `${all}; these ${count === 1 ? "is the one" : `are the ${count}`} for ${label}.` : null,
    };
  return {
    title: `No new ${label} jobs ${when}`,
    intro: `${all ? `${all}, but none were ${label} roles.` : `None were ${label} roles.`} We'll check again ${next}.`,
  };
}
