/**
 * Understanding job emails: unwrap forwarded messages, classify them, and
 * match them to the user's applications. Deterministic and explainable.
 */

export type Classification = "interview_invite" | "rejection" | "assessment" | "offer" | "follow_up" | "general";

export const CLASSIFICATION_LABELS: Record<Classification, string> = {
  interview_invite: "Interview invite",
  rejection: "Rejection",
  assessment: "Assessment",
  offer: "Offer",
  follow_up: "Reply",
  general: "Other",
};

/** Status we'd suggest moving an application to (never applied automatically). */
export const SUGGESTED_STATUS: Partial<Record<Classification, { employment: string; freelance: string }>> = {
  interview_invite: { employment: "interview", freelance: "discussion" },
  assessment: { employment: "assessment", freelance: "discussion" },
  offer: { employment: "offer", freelance: "awarded" },
  rejection: { employment: "rejected", freelance: "declined" },
  follow_up: { employment: "interview", freelance: "client_engaged" },
};

export type Message = { fromEmail: string; fromName: string | null; subject: string; text: string; date: string | null };

const FORWARD_MARKERS = [
  /-{3,}\s*Forwarded message\s*-{3,}/i, // Gmail
  /Begin forwarded message:/i, // Apple Mail
  /-{3,}\s*Original Message\s*-{3,}/i, // Outlook (classic)
  /^_{5,}\s*$/m, // Outlook web divider before From:
];

/** If the user forwarded an email, return the original sender and subject. */
export function unwrapForwarded(m: Message): Message & { forwarded: boolean } {
  const marker = FORWARD_MARKERS.map((r) => m.text.match(r)).find(Boolean);
  if (!marker || marker.index === undefined) return { ...m, forwarded: false };
  const after = m.text.slice(marker.index + marker[0].length);
  const header = after.slice(0, 1500);
  const from = header.match(/^\s*\**From:?\**\s*(.+)$/im)?.[1]?.trim();
  if (!from) return { ...m, forwarded: false };
  const email = from.match(/<?([\w.+'-]+@[\w-]+(?:\.[\w-]+)+)>?/)?.[1] ?? "";
  const name = from.replace(/<[^>]*>/, "").replace(/["*]/g, "").replace(email, "").replace(/\[mailto:[^\]]*\]/i, "").trim() || null;
  const subject = header.match(/^\s*\**Subject:?\**\s*(.+)$/im)?.[1]?.trim() ?? m.subject.replace(/^\s*(fwd?|fw):\s*/i, "");
  const date = header.match(/^\s*\**(?:Date|Sent):?\**\s*(.+)$/im)?.[1]?.trim() ?? null;
  // Body: after the header block (first blank line following the headers).
  const blank = after.search(/\n\s*\n/);
  const body = blank >= 0 ? after.slice(blank).trim() : after.trim();
  return { fromEmail: email.toLowerCase(), fromName: name, subject, text: body, date: date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : m.date, forwarded: true };
}

const RULES: [Classification, RegExp][] = [
  ["offer", /\b(?:pleased|delighted|happy) to (?:offer|extend an offer)|\boffer (?:letter|of employment)\b|\bjob offer\b|\bwe(?:'d| would) like to offer you\b|\bhave been awarded\b|\bcontract (?:has been )?awarded\b/i],
  ["rejection", /\bunfortunately\b|\bnot (?:be )?(?:moving|progressing|proceeding) (?:forward )?with your\b|\b(?:decided|chosen) to (?:move forward|proceed|go ahead) with (?:other|another) candidates?\b|\bregret to (?:inform|let you know)\b|\b(?:was|were|been) unsuccessful\b|\bposition has been filled\b|\bwill not be (?:taking|moving) your application\b/i],
  ["assessment", /\b(?:online |technical |skills? )?assessment\b|\bcoding (?:challenge|test|exercise)\b|\btake[- ]home (?:task|test|exercise)\b|\bcase study\b|\b(?:hackerrank|codility|testgorilla|codesignal|hirevue)\b/i],
  ["interview_invite", /\binterview\b|\b(?:schedule|book|arrange) (?:a |an )?(?:call|chat|meeting|time)\b|\byour availability\b|\b(?:calendly|cal\.com)\b|\b(?:phone|video) (?:screen|call)\b|\bspeak with you\b|\bnext (?:step|stage)s?\b/i],
];

/** First matching rule wins (offers and rejections often also mention interviews). */
export function classify(m: Pick<Message, "subject" | "text">): { classification: Classification; reason: string | null } {
  const text = `${m.subject}\n${m.text.slice(0, 6000)}`;
  for (const [c, rule] of RULES) {
    const hit = text.match(rule);
    if (hit) return { classification: c, reason: hit[0] };
  }
  if (/^\s*re:/i.test(m.subject)) return { classification: "follow_up", reason: "a reply to your email" };
  return { classification: "general", reason: null };
}

/** Is this worth keeping from a connected inbox? (Forwarded mail is always kept.) */
export function looksJobRelated(m: Pick<Message, "subject" | "text">, matched: boolean): boolean {
  if (matched) return true;
  if (classify(m).classification !== "general") return true;
  return /\b(?:your application|application for|applying (?:for|to)|thank you for applying|recruit(?:er|ment|ing)|candidate|hiring|vacancy|job|position|role|proposal|freelance project)\b/i.test(`${m.subject} ${m.text.slice(0, 2000)}`);
}

export type MatchTarget = { id: string; kind: "employment" | "freelance"; title: string; organisation_name: string | null; contact_email: string | null; status: string };
export type MatchResult = { id: string; confidence: "high" | "medium"; reason: string } | null;

const FREE_DOMAINS = new Set(["gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "aol.com", "proton.me", "protonmail.com", "yahoo.co.uk", "hotmail.co.uk"]);
const ATS_DOMAINS = /(?:greenhouse(?:-mail)?\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|myworkday(?:jobs)?\.com|bamboohr\.com|teamtailor\.com|recruitee\.com|icims\.com|jobvite\.com|indeed\.com|linkedin\.com|reed\.co\.uk|upwork\.com|fiverr\.com)$/i;
const STOP = new Set(["ltd", "limited", "inc", "llc", "plc", "group", "the", "and", "co", "company", "uk", "global", "technologies", "technology", "solutions", "services", "gmbh"]);

const tokens = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((t) => t.length >= 3 && !STOP.has(t));

/**
 * Picks the application an email is about. "high" = the sender is the contact
 * saved on the record; "medium" = the company or job title matches clearly.
 */
export function matchApplication(m: Message, targets: MatchTarget[]): MatchResult {
  const from = m.fromEmail.toLowerCase();
  const domain = from.split("@")[1] ?? "";
  const hay = `${m.fromName ?? ""} ${m.subject} ${m.text.slice(0, 4000)}`.toLowerCase();

  const exact = targets.filter((t) => t.contact_email && t.contact_email.toLowerCase() === from);
  if (exact.length === 1) return { id: exact[0]!.id, confidence: "high", reason: `Sent by ${from}, the contact saved on this record` };

  let best: { t: MatchTarget; score: number; reason: string } | null = null;
  let tie = false;
  for (const t of targets) {
    let score = 0;
    const reasons: string[] = [];
    const orgTokens = t.organisation_name ? tokens(t.organisation_name) : [];
    const domainRoot = domain.split(".").slice(0, -1).join(" ");
    if (orgTokens.length && domain && !FREE_DOMAINS.has(domain) && !ATS_DOMAINS.test(domain) && orgTokens.some((tok) => domainRoot.includes(tok))) {
      score += 3;
      reasons.push(`sender's domain (${domain}) matches ${t.organisation_name}`);
    }
    if (t.organisation_name && t.organisation_name.length >= 3 && hay.includes(t.organisation_name.toLowerCase())) {
      score += 2;
      reasons.push(`mentions ${t.organisation_name}`);
    }
    if (t.contact_email && t.contact_email.split("@")[1]?.toLowerCase() === domain && !FREE_DOMAINS.has(domain)) {
      score += 2;
      reasons.push(`same company domain as your contact`);
    }
    const titleTokens = tokens(t.title);
    if (titleTokens.length && titleTokens.filter((tok) => hay.includes(tok)).length >= Math.min(2, titleTokens.length)) {
      score += 1;
      reasons.push(`mentions "${t.title}"`);
    }
    if (score > (best?.score ?? 0)) {
      best = { t, score, reason: reasons.join(", ") };
      tie = false;
    } else if (best && score > 0 && score === best.score) tie = true; // two equally good matches: don't guess
  }
  if (!best || tie || best.score < 3) return null;
  return { id: best.t.id, confidence: "medium", reason: best.reason.charAt(0).toUpperCase() + best.reason.slice(1) };
}
