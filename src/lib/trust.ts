/**
 * Trust signals shown on jobs and companies. Pure functions, so they're the
 * same on every page and easy to test.
 */

/** Same as public.company_key in the database: a company name without "Ltd", "Inc" and so on. */
export function companyKey(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/\b(ltd|limited|inc|llc|plc|gmbh|co|corp|corporation|company|group|uk|the)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// Employer reply score
// ---------------------------------------------------------------------------
export type ReplyStats = { applicants: number; replied: number; medianDays: number | null };

/** "Usually replies", "Sometimes replies" or "Rarely replies", from what members saw. */
export function replyLabel(s: ReplyStats): { tone: "good" | "mid" | "low"; title: string; detail: string } {
  const rate = s.applicants ? s.replied / s.applicants : 0;
  const pct = Math.round(rate * 100);
  const speed =
    s.medianDays === null
      ? ""
      : s.medianDays <= 1
        ? ", usually within a day"
        : s.medianDays <= 14
          ? `, usually within ${s.medianDays} days`
          : `, usually after about ${Math.round(s.medianDays / 7)} weeks`;
  const detail = `${s.replied} of ${s.applicants} Worksphere members who applied heard back (${pct}%)${speed}.`;
  if (rate >= 0.6) return { tone: "good", title: "Usually replies", detail };
  if (rate >= 0.3) return { tone: "mid", title: "Sometimes replies", detail };
  return { tone: "low", title: "Rarely replies", detail };
}

// ---------------------------------------------------------------------------
// Can they pay you where you live? (remote jobs)
// ---------------------------------------------------------------------------
export type Reach = {
  /** yes: they hire where you are; no: they don't; check: not stated. */
  verdict: "yes" | "no" | "check";
  title: string;
  /** How you'd be paid, when the listing says. */
  how: string | null;
  /** Anything else worth knowing (working hours). */
  note: string | null;
};

const EOR = /\b(deel|oyster(?:\s?hr)?|remote\.com|rippling|papaya global|velocity global|multiplier|omnipresent|globalization partners|g-p\b|letsdeel|employer of record|eor)\b/i;
const CONTRACTOR = /\b(independent contractor|contractor (?:role|position|basis|agreement)|as a contractor|1099|b2b contract|freelance contract|contract-to-hire|paid (?:hourly|per hour))\b/i;
const US_ONLY = /\b(?:must (?:be|reside|live) (?:located |based )?in the (?:us|u\.s\.|united states)|(?:us|u\.s\.) (?:citizens?|residents?) only|authori[sz]ed to work in the (?:us|u\.s\.|united states)|(?:us|usa|u\.s\.)[- ]only|within the (?:us|united states) only|w-?2 (?:only|employees?))\b/i;
const EU_ONLY = /\b(?:eu|europe|european union|uk) (?:only|residents? only)|must (?:be|reside|live) in (?:the )?(?:eu|europe|uk)\b/i;
const US_HOURS = /\b(?:(?:est|pst|cst|et|pt)\b.{0,30}\b(?:hours|overlap|time ?zone)|us (?:business )?hours|overlap with (?:us|north american))\b/i;
const OPEN_WORLD = /\b(worldwide|anywhere|global(?:ly)?|any country|all countries|work from anywhere)\b/i;
// The whole continent or region, not one country in it ("South Africa").
const AFRICA = /(?<!south |north |central )\b(africa|emea|sub-saharan)\b/i;

const COUNTRY_NAMES: Record<string, string> = {
  NG: "Nigeria", GH: "Ghana", KE: "Kenya", ZA: "South Africa", EG: "Egypt", RW: "Rwanda", UG: "Uganda", TZ: "Tanzania",
  GB: "the UK", US: "the US", CA: "Canada", IN: "India",
};

/**
 * For a remote job: whether the employer hires where the person lives, and
 * how they'd pay, read from the listing's own words. Never a guarantee: it
 * says what the listing says and when it doesn't say.
 */
export function remoteReach(
  job: { arrangement: string; country: string | null; location_text: string | null; description: string | null; employment_type?: string | null },
  viewerCountry: string | null,
): Reach | null {
  if (job.arrangement !== "remote") return null;
  const where = (job.location_text ?? "").toLowerCase();
  const text = `${job.location_text ?? ""}\n${job.description ?? ""}`;
  const vc = (viewerCountry ?? "NG").toUpperCase();
  const place = COUNTRY_NAMES[vc] ?? "your country";
  const placeName = COUNTRY_NAMES[vc]?.replace(/^the /, "") ?? "";

  const how = EOR.test(text)
    ? `They pay through ${(text.match(EOR)?.[0] ?? "an employer of record").replace(/^./, (c) => c.toUpperCase())}, an employer-of-record service, so you can be paid properly in ${place}.`
    : CONTRACTOR.test(text) || job.employment_type === "contract" || job.employment_type === "freelance"
      ? `It's a contractor role: you'd invoice them and get paid into a dollar account (Payoneer, Grey, Cleva or a domiciliary account).`
      : null;
  const note = US_HOURS.test(text) ? "Expects some overlap with US working hours." : null;

  const named = placeName && where.includes(placeName.toLowerCase());
  const countryCode = (job.country ?? "").toUpperCase();
  if (named || countryCode === vc) return { verdict: "yes", title: `Open to people in ${place}`, how, note };
  if (US_ONLY.test(text) && vc !== "US") return { verdict: "no", title: "Only hires in the US", how: null, note };
  if (EU_ONLY.test(text) && !["GB", "IE", "FR", "DE", "NL", "ES", "IT", "PT", "BE", "SE", "PL"].includes(vc))
    return { verdict: "no", title: "Only hires in Europe or the UK", how: null, note };
  if (OPEN_WORLD.test(where) || (AFRICA.test(where) && ["NG", "GH", "KE", "ZA", "EG", "RW", "UG", "TZ"].includes(vc)))
    return { verdict: "yes", title: `Open to people in ${place}`, how, note };
  if (countryCode && countryCode !== vc) return { verdict: "no", title: `Hires in ${COUNTRY_NAMES[countryCode] ?? countryCode} only`, how: null, note };
  if (how) return { verdict: "yes", title: `Can likely hire you in ${place}`, how, note };
  return { verdict: "check", title: `Not stated whether they hire in ${place}`, how: null, note: note ?? "Ask before you spend time on it: “Can you hire someone based in " + (placeName || "my country") + "?”" };
}

// ---------------------------------------------------------------------------
// Salaries
// ---------------------------------------------------------------------------
export type SalaryRow = { scope: "city" | "country"; currency: string; people: number; low: number; median: number; high: number };

/** Removes an email or phone number someone typed into a shared question. */
export function scrubContact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email removed]")
    .replace(/\+?\d(?:[\s-]?\d){7,}/g, "[number removed]")
    .replace(/\s+/g, " ")
    .trim();
}
