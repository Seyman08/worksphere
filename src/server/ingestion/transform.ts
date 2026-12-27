import {
  cleanTitle,
  contentHash,
  dedupeKey,
  detectArrangement,
  detectCategory,
  detectCountry,
  detectEmploymentType,
  detectExperienceYears,
  detectSeniority,
  detectSponsorship,
  htmlToText,
  plausiblePeriod,
} from "./normalise";
import { extractSkills } from "./skills";
import type { IngestItem, ParsedListing } from "./types";

const ISO_COUNTRY = /^[A-Z]{2}$/;

/** Classifies and normalises one parsed listing into the ingestion payload. */
export function toIngestItem(listing: ParsedListing): IngestItem | null {
  const title = cleanTitle(listing.title);
  if (!title) return null;

  const description = htmlToText(listing.descriptionHtml);
  const city = listing.city?.trim() || null;
  const country =
    (listing.countryHint && ISO_COUNTRY.test(listing.countryHint) ? listing.countryHint : null) ??
    detectCountry(listing.countryHint, listing.locationText);
  const arrangement = detectArrangement({
    remote: listing.remote,
    hybrid: listing.hybrid,
    text: listing.locationText,
    hasCity: Boolean(city || country),
  });
  const category = detectCategory(title, listing.employmentTypeText);
  const employmentType = detectEmploymentType(listing.employmentTypeText) ?? (category === "internship" ? "internship" : null);
  const rawSalary = listing.salary && listing.salary.currency ? listing.salary : null;
  // Fix sources that call every salary "a year" (an hourly rate isn't US$70 a year).
  const salary = rawSalary ? { ...rawSalary, period: plausiblePeriod(rawSalary, `${listing.title}\n${listing.descriptionHtml ?? ""}`) } : null;
  const organisation = listing.organisationName?.trim() || null;

  const employment =
    category === "employment" || category === "temporary" || category === "graduate_programme"
      ? {
          employment_type: employmentType,
          salary_min: salary?.min ?? null,
          salary_max: salary?.max ?? null,
          salary_currency: salary?.currency ?? null,
          salary_period: salary?.period ?? null,
          seniority: detectSeniority(listing.seniorityText, title),
          experience_years_min: detectExperienceYears(description),
          sponsorship_available: detectSponsorship(description),
        }
      : null;

  const contract =
    category === "contract" || category === "consulting"
      ? {
          contract_type: null,
          duration_text: null,
          rate_min: salary?.min ?? null,
          rate_max: salary?.max ?? null,
          rate_currency: salary?.currency ?? null,
          rate_period: salary?.period ?? null,
          renewal_possible: null,
        }
      : null;

  const internship =
    category === "internship"
      ? {
          programme_type: "internship" as const,
          duration_text: null,
          stipend_min: salary?.min ?? null,
          stipend_max: salary?.max ?? null,
          stipend_currency: salary?.currency ?? null,
          stipend_period: salary?.period ?? null,
        }
      : null;

  const opportunity = {
    category,
    title,
    description,
    organisation_name: organisation,
    country,
    city,
    location_text: listing.locationText?.trim() || null,
    arrangement,
    industry: listing.industry?.trim() || null,
    original_url: listing.originalUrl,
    apply_url: listing.applyUrl,
    published_at: listing.publishedAt,
    deadline_at: null,
    expires_at: listing.expiresAt ?? null,
    dedupe_key: dedupeKey(title, organisation, arrangement, country, city),
  };
  const skills = extractSkills(title, description, listing.tags ?? []);

  return {
    external_id: listing.externalId,
    external_url: listing.externalUrl,
    // Hash the normalised result, so cosmetic changes in the source don't count as updates.
    content_hash: contentHash({ opportunity, employment, contract, internship, skills }),
    // The source's whole original reply isn't kept: it doubled the database size
    // (every description twice) and nothing reads it. The cleaned job is saved instead.
    raw: {},
    opportunity,
    employment,
    contract,
    internship,
    freelance: null,
    skills,
  };
}
