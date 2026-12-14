/**
 * Explainable listing checks. Deterministic rules only: each signal says what
 * was found and where. Nothing here claims a listing is "safe" or "verified";
 * the strongest positive outcome is "good signs".
 */

export type RiskStatus = "information_available" | "verification_incomplete" | "potential_risk" | "strong_legitimacy";
export type Signal = { tone: "warning" | "positive" | "info"; severity?: "high" | "medium"; text: string; evidence?: string };
export type RiskAssessment = { status: RiskStatus; label: string; summary: string; signals: Signal[] };

export type RiskInput = {
  title: string;
  description: string | null;
  organisationName: string | null;
  sourceKind: string | null; // opportunity_sources.kind
  sourceName: string | null;
  isUserSubmitted: boolean;
  openReports: number;
  organisationWebsite?: string | null;
  client?: {
    payment_verified: boolean | null;
    identity_verified: boolean | null;
    hires_count: number | null;
    total_spent: number | null;
    total_spent_currency: string | null;
    review_count: number | null;
    average_rating: number | null;
  } | null;
};

export const RISK_LABELS: Record<RiskStatus, string> = {
  potential_risk: "Check carefully",
  strong_legitimacy: "Good signs",
  information_available: "Some information available",
  verification_incomplete: "Not enough information",
};

type Rule = { pattern: RegExp; severity: "high" | "medium"; text: string };

const RULES: Rule[] = [
  {
    pattern: /\b(?:registration|application|training|processing|onboarding|admin(?:istration)?|starter[- ]?kit|security|placement)\s+(?:fee|fees|charge|cost|deposit)\b|\bpay (?:a|an|the|your)?\s*(?:small\s+)?(?:fee|deposit)\b|\brefundable deposit\b/i,
    severity: "high",
    text: "Asks you to pay a fee or deposit. Real employers don't charge you to apply or start.",
  },
  {
    pattern: /\b(?:gift ?cards?|itunes cards?|steam cards?|bitcoin|btc|usdt|crypto(?:currency)?)\b/i,
    severity: "high",
    text: "Mentions gift cards or cryptocurrency, which are common in payment scams.",
  },
  {
    pattern: /\b(?:bank (?:account )?details|account number|sort code|bvn|national insurance number|social security(?: number)?|ssn|passport (?:copy|number|scan)|copy of your (?:passport|id))\b/i,
    severity: "high",
    text: "Asks for bank or identity details. Only share these after you've been hired and checked the employer.",
  },
  {
    pattern: /\b(?:cheque|check) (?:will be )?(?:sent|mailed)\b.{0,80}\b(?:deposit|send back|return|forward)\b|\breshipp?ing\b|\bpackage forwarding\b/i,
    severity: "high",
    text: "Describes forwarding money or parcels, a known scam pattern.",
  },
  {
    pattern: /\b(?:contact|message|text|reach|apply|chat)(?: us| me)? (?:on|via|through|by) (?:whats ?app|telegram|signal|wechat)\b|\b(?:whats ?app|telegram)(?: only| number)\b/i,
    severity: "medium",
    text: "Asks you to move to WhatsApp or Telegram instead of an official channel.",
  },
  {
    pattern: /\bno (?:interview|experience|skills?) (?:required|needed)\b.{0,120}\b(?:earn|make|paid)\b|\b(?:earn|make) (?:up to )?[£$€₦]\s?\d[\d,]{2,}\s*(?:\+\s*)?(?:per|a|\/|every)\s*(?:day|week)\b/i,
    severity: "medium",
    text: "Promises high earnings for little or no experience.",
  },
  {
    pattern: /\b(?:act (?:now|fast)|limited (?:slots|spaces|positions) (?:left|available)|hired (?:immediately|today) without|no interview(?: is)? (?:needed|required|necessary))\b/i,
    severity: "medium",
    text: "Uses pressure or skips the interview, which real hiring rarely does.",
  },
];

const PERSONAL_EMAIL = /\b[\w.+-]+@(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|icloud|aol|proton(?:mail)?)\.[a-z.]+\b/i;

function excerpt(text: string, match: RegExpMatchArray): string {
  const start = Math.max(0, (match.index ?? 0) - 40);
  const end = Math.min(text.length, (match.index ?? 0) + match[0].length + 40);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

export function assessListing(input: RiskInput): RiskAssessment {
  const signals: Signal[] = [];
  const text = `${input.title}\n${input.description ?? ""}`;

  for (const rule of RULES) {
    const m = text.match(rule.pattern);
    if (m) signals.push({ tone: "warning", severity: rule.severity, text: rule.text, evidence: excerpt(text, m) });
  }
  const email = text.match(PERSONAL_EMAIL);
  if (email && input.organisationName) {
    signals.push({ tone: "warning", severity: "medium", text: `Gives a personal email address for ${input.organisationName}. Companies usually use their own domain.`, evidence: email[0] });
  }
  if (input.openReports > 0) {
    signals.push({
      tone: "warning",
      severity: input.openReports >= 3 ? "high" : "medium",
      text: `${input.openReports} ${input.openReports === 1 ? "person has" : "people have"} reported this listing. Reports are being reviewed.`,
    });
  }

  // Positive or neutral information (never "verified").
  if (input.sourceKind === "ats_board") {
    signals.push({ tone: "positive", text: `Comes from the employer's own careers page${input.sourceName ? ` (via ${input.sourceName})` : ""}, not a third-party board.` });
  }
  if (input.organisationWebsite) signals.push({ tone: "info", text: `Employer website on record: ${input.organisationWebsite}` });
  const c = input.client;
  if (c) {
    if (c.payment_verified === true) signals.push({ tone: "positive", text: "The platform says this client's payment method is verified." });
    if (c.payment_verified === false) signals.push({ tone: "warning", severity: "medium", text: "The platform says this client's payment method is not verified." });
    if (c.identity_verified === true) signals.push({ tone: "positive", text: "The platform says this client's identity is verified." });
    if (c.hires_count !== null) signals.push({ tone: "info", text: `Client has hired ${c.hires_count} time${c.hires_count === 1 ? "" : "s"} on the platform.` });
    if (c.total_spent !== null) signals.push({ tone: "info", text: `Client has spent ${c.total_spent_currency ?? ""} ${Math.round(c.total_spent).toLocaleString("en-GB")} on the platform.`.replace("  ", " ") });
    if (c.review_count && c.average_rating !== null) signals.push({ tone: "info", text: `Rated ${c.average_rating} from ${c.review_count} review${c.review_count === 1 ? "" : "s"}.` });
  }
  if (!input.organisationName) signals.push({ tone: "info", text: "The employer or client isn't named." });
  if ((input.description ?? "").trim().length < 200) signals.push({ tone: "info", text: "Very little detail about the role." });
  if (input.isUserSubmitted) signals.push({ tone: "info", text: "Added by you, so no one else has checked it." });

  const high = signals.filter((s) => s.severity === "high").length;
  const medium = signals.filter((s) => s.severity === "medium").length;
  const warnings = high + medium;
  const positives = signals.filter((s) => s.tone === "positive").length;

  const status: RiskStatus =
    high > 0 || medium >= 2
      ? "potential_risk"
      : warnings === 0 && input.sourceKind === "ats_board" && Boolean(input.organisationName)
        ? "strong_legitimacy"
        : positives > 0 || (input.organisationName && (input.description ?? "").trim().length >= 200)
          ? "information_available"
          : "verification_incomplete";

  const summary = {
    potential_risk: "We found warning signs. Read them before you apply or share any details.",
    strong_legitimacy: "No warning signs found, and the listing comes straight from the employer's own careers page. Still never pay to apply.",
    information_available:
      warnings > 0 ? "One thing to check below. Otherwise nothing unusual found." : "No warning signs found in the listing. That doesn't prove it's genuine, so check the employer yourself.",
    verification_incomplete: "There isn't enough information to judge this listing. Check the employer yourself before applying.",
  }[status];

  return { status, label: RISK_LABELS[status], summary, signals };
}
