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

/**
 * Is the email about a job or freelance process at all (an application, an
 * interview, a role, an offer)? Words like "unfortunately" or "next steps"
 * mean nothing on their own: newsletters and shops use them too.
 */
const JOB_CONTEXT = /\b(?:your application|application (?:for|to)|applied (?:for|to)|applying (?:for|to)|thank(?:s| you) for (?:applying|your application|your interest in)|your interest in (?:the|this|our)|your candidacy|candidates?\b|interview(?:s|ed|ing)?\b|recruiter|recruitment|recruiting|hiring (?:manager|team|process)|talent (?:acquisition|team)|(?:the|this|our) (?:role|position|vacancy|opening|job)\b|job offer|offer of employment|shortlisted|your proposal|your bid|the project you)/i;

export function hasJobContext(m: Pick<Message, "subject" | "text">): boolean {
  return JOB_CONTEXT.test(`${m.subject}\n${m.text.slice(0, 6000)}`);
}

/**
 * First matching rule wins (offers and rejections often also mention
 * interviews). Without job context everything is "general".
 */
export function classify(m: Pick<Message, "subject" | "text">): { classification: Classification; reason: string | null } {
  if (!hasJobContext(m)) return { classification: "general", reason: null };
  const text = `${m.subject}\n${m.text.slice(0, 6000)}`;
  for (const [c, rule] of RULES) {
    const hit = text.match(rule);
    if (hit) return { classification: c, reason: hit[0] };
  }
  if (/^\s*re:/i.test(m.subject)) return { classification: "follow_up", reason: "a reply to your email" };
  return { classification: "general", reason: null };
}

export type MatchTarget = { id: string; kind: "employment" | "freelance"; title: string; organisation_name: string | null; contact_email: string | null; status: string };
export type MatchResult = { id: string; confidence: "high" | "medium"; reason: string } | null;

const FREE_DOMAINS = new Set(["gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "aol.com", "proton.me", "protonmail.com", "yahoo.co.uk", "hotmail.co.uk"]);
const ATS_DOMAINS = /(?:greenhouse(?:-mail)?\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|myworkday(?:jobs)?\.com|bamboohr\.com|teamtailor\.com|recruitee\.com|icims\.com|jobvite\.com|indeed\.com|linkedin\.com|reed\.co\.uk|upwork\.com|fiverr\.com|twine\.net|freelancer\.com|peopleperhour\.com|contra\.com)$/i;
const STOP = new Set(["ltd", "limited", "inc", "llc", "plc", "group", "the", "and", "co", "company", "uk", "global", "technologies", "technology", "solutions", "services", "gmbh"]);

const tokens = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((t) => t.length >= 3 && !STOP.has(t));

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (hay: string, phrase: string) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRe(phrase.toLowerCase())}(?:$|[^\\p{L}\\p{N}])`, "u").test(hay);

export type InboxDecision = { keep: boolean; match: MatchResult; jobContext: boolean };

/**
 * Picks the application an email is about.
 * - "high": the sender is the contact saved on the record.
 * - "medium": the email is about a job process AND names that record's
 *   company (or comes from its domain) or its job title.
 * Two equally good matches means we don't guess.
 */
export function matchApplication(m: Message, targets: MatchTarget[]): MatchResult {
  return decideEmail(m, targets).match;
}

/**
 * Whether to keep an email from a connected inbox, cross-referenced with the
 * user's tracked applications. Only emails tied to something they track are
 * kept: from the saved contact, or about a job process and naming a tracked
 * company or job title. Everything else is dropped unread.
 */
export function decideEmail(m: Message, targets: MatchTarget[]): InboxDecision {
  const from = m.fromEmail.toLowerCase();
  const domain = from.split("@")[1] ?? "";
  const hay = `${m.fromName ?? ""} ${m.subject} ${m.text.slice(0, 6000)}`.toLowerCase();
  const jobContext = hasJobContext(m);

  const exact = targets.filter((t) => t.contact_email && t.contact_email.toLowerCase() === from);
  if (exact.length === 1) return { keep: true, jobContext, match: { id: exact[0]!.id, confidence: "high", reason: `Sent by ${from}, the contact saved on this record` } };
  if (!jobContext) return { keep: false, jobContext, match: null };

  const domainRoot = domain.split(".").slice(0, -1).join(" ");
  const companyDomain = Boolean(domain) && !FREE_DOMAINS.has(domain) && !ATS_DOMAINS.test(domain);
  let best: { t: MatchTarget; score: number; reason: string } | null = null;
  let tie = false;
  for (const t of targets) {
    let score = 0;
    const reasons: string[] = [];
    const org = t.organisation_name?.trim() ?? "";
    const orgTokens = org ? tokens(org) : [];
    if (orgTokens.length && companyDomain && orgTokens.some((tok) => domainRoot.split(/\s+/).includes(tok))) {
      score += 3;
      reasons.push(`it's from ${org}'s email domain (${domain})`);
    } else if (org.length >= 3 && hasWord(hay, org)) {
      score += 3;
      reasons.push(`it mentions ${org}`);
    } else if (t.contact_email && companyDomain && t.contact_email.split("@")[1]?.toLowerCase() === domain) {
      score += 2;
      reasons.push("it's from the same company as your saved contact");
    }
    const title = t.title.trim();
    if (title.length >= 3 && hasWord(hay, title)) {
      score += 2;
      reasons.push(`it mentions "${title}"`);
    } else {
      const tt = tokens(title);
      if (tt.length >= 2 && tt.filter((tok) => hasWord(hay, tok)).length >= Math.max(2, Math.ceil(tt.length * 0.6))) {
        score += 1;
        reasons.push(`it mentions most of "${title}"`);
      }
    }
    if (score > (best?.score ?? 0)) {
      best = { t, score, reason: reasons.join(" and ") };
      tie = false;
    } else if (best && score > 0 && score === best.score) tie = true;
  }
  // A job email that names something you track is kept; it's only linked
  // as a suggestion when one record clearly fits.
  const referenced = Boolean(best && best.score >= 2);
  const match: MatchResult = referenced && !tie ? { id: best!.t.id, confidence: "medium", reason: best!.reason.charAt(0).toUpperCase() + best!.reason.slice(1) } : null;
  return { keep: referenced, jobContext, match };
}

/**
 * Gmail search terms built from what the user tracks, so Gmail only returns
 * emails that could be about their applications.
 */
export function gmailQueryTerms(targets: MatchTarget[], max = 30): string | null {
  const terms = new Set<string>();
  for (const t of targets) {
    if (t.contact_email) terms.add(`from:${t.contact_email.toLowerCase()}`);
    const org = t.organisation_name?.trim();
    if (org && org.length >= 3) terms.add(`"${org.replace(/"/g, "").slice(0, 60)}"`);
    if (t.title.trim().length >= 3) terms.add(`"${t.title.replace(/"/g, "").trim().slice(0, 60)}"`);
    if (terms.size >= max) break;
  }
  if (!terms.size) return null;
  return `(${[...terms].slice(0, max).join(" OR ")})`;
}
