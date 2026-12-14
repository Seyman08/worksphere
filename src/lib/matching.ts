import { skillKey } from "./skill-canonical";

/**
 * Explainable matching. Deterministic rules, no AI: every point in the
 * score comes from a factor the user can read. Factors with missing
 * information are left out of the score rather than counted against
 * the user ("unknown" is not "unsuitable").
 */

export type MatchProfile = {
  skills: string[]; // display names
  preferredTitles: string[];
  yearsExperience: number | null;
  careerLevel: string | null;
  arrangements: string[];
  employmentTypes: string[];
  country: string | null;
  desiredLocations: string[];
  willingToRelocate: boolean | null;
  salaryMin: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  hourlyRateMin: number | null;
  needsSponsorship: boolean | null;
};

export type MatchOpportunity = {
  title: string;
  category: string;
  arrangement: string;
  country: string | null;
  location_text: string | null;
  skills: string[];
  employment_type?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
  seniority?: string | null;
  experience_years_min?: number | null;
  sponsorship_available?: boolean | null;
  hourly_min?: number | null;
  hourly_max?: number | null;
  freelance_currency?: string | null;
};

export type FactorStatus = "match" | "partial" | "mismatch" | "unknown";
export type MatchFactor = { key: string; label: string; status: FactorStatus; detail: string; weight: number; points: number };
export type MatchResult = {
  /** 0–100, or null when too little is known to score fairly. */
  score: number | null;
  band: "strong" | "good" | "partial" | "weak" | "unknown";
  summary: string;
  factors: MatchFactor[];
};

const LEVELS = ["entry", "junior", "mid", "senior", "lead", "principal", "executive"];
const STOPWORDS = new Set(["senior", "junior", "lead", "principal", "staff", "head", "of", "and", "the", "a", "an", "for", "with", "in", "at", "i", "ii", "iii", "sr", "jr", "remote", "hybrid", "&", "-", "mid", "level", "entry"]);
const ANNUAL: Record<string, number> = { hour: 2080, day: 260, week: 52, month: 12, year: 1 };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
const tokens = (s: string) => new Set(norm(s).split(" ").filter((t) => t && !STOPWORDS.has(t)));
const list = (items: string[], max = 3) => (items.length > max ? `${items.slice(0, max).join(", ")} and ${items.length - max} more` : items.join(", "));

function annual(amount: number | null | undefined, period: string | null | undefined): number | null {
  if (!amount || !period || !ANNUAL[period]) return null;
  return amount * ANNUAL[period]!;
}

function factor(key: string, label: string, weight: number, status: FactorStatus, detail: string, points?: number): MatchFactor {
  const p = points ?? (status === "match" ? 1 : status === "partial" ? 0.5 : 0);
  return { key, label, weight, status, detail, points: status === "unknown" ? 0 : p };
}

export function scoreMatch(profile: MatchProfile, opp: MatchOpportunity): MatchResult {
  const factors: MatchFactor[] = [];

  // Skills (40)
  if (!opp.skills.length) factors.push(factor("skills", "Skills", 40, "unknown", "The listing doesn't name specific skills."));
  else if (!profile.skills.length) factors.push(factor("skills", "Skills", 40, "unknown", "Add skills to your profile to compare."));
  else {
    // "WordPress" on a profile matches "WordPress development" in a listing.
    const mine = new Set(profile.skills.map(skillKey));
    const have = opp.skills.filter((s) => mine.has(skillKey(s)));
    const missing = opp.skills.filter((s) => !mine.has(skillKey(s)));
    const ratio = have.length / opp.skills.length;
    const status: FactorStatus = ratio >= 0.6 ? "match" : ratio > 0 ? "partial" : "mismatch";
    const detail = have.length
      ? `Your profile includes ${list(have)} (${have.length} of ${opp.skills.length} listed).${missing.length ? ` Not on your profile: ${list(missing)}.` : ""}`
      : `None of the listed skills (${list(opp.skills)}) are on your profile.`;
    factors.push(factor("skills", "Skills", 40, status, detail, Math.min(1, ratio / 0.8)));
  }

  // Role/title (20)
  if (!profile.preferredTitles.length) factors.push(factor("title", "Role", 20, "unknown", "Add target job titles to your profile to compare."));
  else {
    const oppTokens = tokens(opp.title);
    let best = 0;
    let bestTitle = "";
    for (const t of profile.preferredTitles) {
      const mine = tokens(t);
      if (!mine.size) continue;
      const overlap = [...mine].filter((x) => oppTokens.has(x)).length / mine.size;
      if (overlap > best) [best, bestTitle] = [overlap, t];
    }
    factors.push(
      best >= 0.99
        ? factor("title", "Role", 20, "match", `Matches your target role "${bestTitle}".`)
        : best > 0
          ? factor("title", "Role", 20, "partial", `Similar to your target role "${bestTitle}".`)
          : factor("title", "Role", 20, "mismatch", `Not one of your target roles (${list(profile.preferredTitles)}).`),
    );
  }

  // Way of working (10)
  if (opp.arrangement === "unspecified") factors.push(factor("arrangement", "Way of working", 10, "unknown", "The listing doesn't say if it's remote, hybrid or on-site."));
  else if (!profile.arrangements.length) factors.push(factor("arrangement", "Way of working", 10, "unknown", "Set your preferred ways of working to compare."));
  else {
    const label = opp.arrangement === "on_site" ? "on-site" : opp.arrangement;
    factors.push(
      profile.arrangements.includes(opp.arrangement)
        ? factor("arrangement", "Way of working", 10, "match", `It's ${label}, which you're open to.`)
        : factor("arrangement", "Way of working", 10, "mismatch", `It's ${label}; your preferences are ${profile.arrangements.map((a) => (a === "on_site" ? "on-site" : a)).join(", ")}.`),
    );
  }

  // Location (10)
  if (opp.arrangement === "remote") factors.push(factor("location", "Location", 10, "match", "Remote, so location is less of a factor. Check the listing for country restrictions."));
  else if (!opp.country && !opp.location_text) factors.push(factor("location", "Location", 10, "unknown", "The listing doesn't give a location."));
  else if (!profile.country && !profile.desiredLocations.length) factors.push(factor("location", "Location", 10, "unknown", "Add your country to compare locations."));
  else {
    const place = opp.location_text ?? opp.country ?? "";
    const inDesired = profile.desiredLocations.some((l) => norm(place).includes(norm(l)) || (opp.country && norm(l) === norm(opp.country)));
    if ((opp.country && opp.country === profile.country) || inDesired) factors.push(factor("location", "Location", 10, "match", `Based in ${place}, where you want to work.`));
    else if (profile.willingToRelocate) factors.push(factor("location", "Location", 10, "partial", `Based in ${place}; you're open to relocating.`));
    else factors.push(factor("location", "Location", 10, "mismatch", `Based in ${place}, outside your preferred locations.`));
  }

  // Experience (10)
  if (opp.experience_years_min == null) factors.push(factor("experience", "Experience", 10, "unknown", "The listing doesn't state years of experience."));
  else if (profile.yearsExperience == null) factors.push(factor("experience", "Experience", 10, "unknown", "Add your years of experience to compare."));
  else {
    const need = opp.experience_years_min;
    const have = profile.yearsExperience;
    factors.push(
      have >= need
        ? factor("experience", "Experience", 10, "match", `Asks for ${need}+ years; you have ${have}.`)
        : have >= need - 2
          ? factor("experience", "Experience", 10, "partial", `Asks for ${need} years of experience and your profile indicates ${have}.`)
          : factor("experience", "Experience", 10, "mismatch", `Asks for ${need} years of experience and your profile indicates ${have}.`),
    );
  }

  // Seniority (5)
  const oppLevel = opp.seniority ? LEVELS.indexOf(opp.seniority) : -1;
  const myLevel = profile.careerLevel ? LEVELS.indexOf(profile.careerLevel) : -1;
  if (oppLevel < 0 || myLevel < 0) factors.push(factor("seniority", "Seniority", 5, "unknown", oppLevel < 0 ? "Seniority isn't stated." : "Set your career level to compare."));
  else {
    const gap = Math.abs(oppLevel - myLevel);
    factors.push(factor("seniority", "Seniority", 5, gap === 0 ? "match" : gap === 1 ? "partial" : "mismatch", `${opp.seniority} level role; you're ${profile.careerLevel}.`));
  }

  // Pay (5)
  const oppAnnual = annual(opp.salary_max ?? opp.salary_min, opp.salary_period);
  const myAnnual = annual(profile.salaryMin, profile.salaryPeriod);
  if (opp.hourly_max && profile.hourlyRateMin && opp.freelance_currency && opp.freelance_currency === profile.salaryCurrency) {
    factors.push(
      opp.hourly_max >= profile.hourlyRateMin
        ? factor("pay", "Pay", 5, "match", `Pays up to ${opp.freelance_currency} ${opp.hourly_max}/hour, above your minimum.`)
        : factor("pay", "Pay", 5, "mismatch", `Pays up to ${opp.freelance_currency} ${opp.hourly_max}/hour, below your minimum.`),
    );
  } else if (!oppAnnual) factors.push(factor("pay", "Pay", 5, "unknown", "Pay isn't listed."));
  else if (!myAnnual || !profile.salaryCurrency) factors.push(factor("pay", "Pay", 5, "unknown", "Add your salary expectation to compare pay."));
  else if (opp.salary_currency !== profile.salaryCurrency) factors.push(factor("pay", "Pay", 5, "unknown", `Pay is in ${opp.salary_currency}; your expectation is in ${profile.salaryCurrency}.`));
  else
    factors.push(
      oppAnnual >= myAnnual
        ? factor("pay", "Pay", 5, "match", "Pay meets your expectation.")
        : factor("pay", "Pay", 5, "mismatch", "Listed pay is below your expectation."),
    );

  // Visa sponsorship (only scored when the user needs it)
  if (profile.needsSponsorship === true) {
    if (opp.arrangement === "remote") factors.push(factor("sponsorship", "Visa sponsorship", 10, "unknown", "Remote role; check whether you can work from your country."));
    else if (opp.sponsorship_available === true) factors.push(factor("sponsorship", "Visa sponsorship", 10, "match", "The listing says sponsorship is available."));
    else if (opp.sponsorship_available === false) factors.push(factor("sponsorship", "Visa sponsorship", 10, "mismatch", "The listing says it can't offer sponsorship."));
    else factors.push(factor("sponsorship", "Visa sponsorship", 10, "unknown", "The listing doesn't mention sponsorship; ask the employer."));
  }

  const known = factors.filter((f) => f.status !== "unknown");
  const knownWeight = known.reduce((s, f) => s + f.weight, 0);
  // Too little to go on: say so rather than show a misleading number.
  if (knownWeight < 30) {
    return { score: null, band: "unknown", summary: "Not enough information to score this match yet.", factors };
  }
  const score = Math.round((100 * known.reduce((s, f) => s + f.weight * f.points, 0)) / knownWeight);
  const band = score >= 80 ? "strong" : score >= 60 ? "good" : score >= 40 ? "partial" : "weak";
  const lead = known.filter((f) => f.status === "match").sort((a, b) => b.weight - a.weight)[0];
  const gap = known.filter((f) => f.status === "mismatch").sort((a, b) => b.weight - a.weight)[0];
  const summary =
    band === "strong" || band === "good"
      ? `${band === "strong" ? "Strong" : "Good"} match${lead ? `: ${lead.detail.charAt(0).toLowerCase()}${lead.detail.slice(1)}` : "."}`
      : `${band === "partial" ? "Partial" : "Weak"} match${gap ? `: ${gap.detail.charAt(0).toLowerCase()}${gap.detail.slice(1)}` : "."}`;
  return { score, band, summary, factors };
}

/** Builds the matching profile from database rows. */
export function toMatchProfile(profile: Record<string, unknown> | null, skills: string[]): MatchProfile {
  const p = profile ?? {};
  const arr = (k: string) => (Array.isArray(p[k]) ? (p[k] as string[]) : []);
  const num = (k: string) => (p[k] === null || p[k] === undefined ? null : Number(p[k]));
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : null);
  const b = (k: string) => (typeof p[k] === "boolean" ? (p[k] as boolean) : null);
  return {
    skills,
    preferredTitles: arr("preferred_titles"),
    yearsExperience: num("years_experience"),
    careerLevel: s("career_level"),
    arrangements: arr("preferred_arrangements"),
    employmentTypes: arr("preferred_employment_types"),
    country: s("country"),
    desiredLocations: arr("desired_locations"),
    willingToRelocate: b("willing_to_relocate"),
    salaryMin: num("salary_min"),
    salaryCurrency: s("salary_currency"),
    salaryPeriod: s("salary_period"),
    hourlyRateMin: num("hourly_rate_min"),
    needsSponsorship: b("needs_sponsorship"),
  };
}
