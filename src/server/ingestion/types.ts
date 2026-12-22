/** Shapes shared by every connector. Nothing here imports Next.js, so the
 * same code runs in the cron route and in `npm run ingest`. */

export type Category =
  | "employment" | "freelance" | "contract" | "internship" | "graduate_programme" | "temporary" | "gig" | "consulting";
export type Arrangement = "remote" | "hybrid" | "on_site" | "unspecified";
export type EmploymentType = "full_time" | "part_time" | "temporary" | "internship" | "apprenticeship" | "other";
export type PayPeriod = "hour" | "day" | "week" | "month" | "year" | "project";

export type EmploymentDetails = {
  employment_type: EmploymentType | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: PayPeriod | null;
  seniority: string | null;
  experience_years_min: number | null;
  sponsorship_available: boolean | null;
};

export type ContractDetails = {
  contract_type: string | null;
  duration_text: string | null;
  rate_min: number | null;
  rate_max: number | null;
  rate_currency: string | null;
  rate_period: PayPeriod | null;
  renewal_possible: boolean | null;
};

export type InternshipDetails = {
  programme_type: "internship" | "placement" | "graduate_scheme" | "apprenticeship" | "trainee";
  duration_text: string | null;
  stipend_min: number | null;
  stipend_max: number | null;
  stipend_currency: string | null;
  stipend_period: PayPeriod | null;
};

/** What a connector extracts from one listing, before classification. */
export type ParsedListing = {
  externalId: string;
  externalUrl: string;
  title: string;
  organisationName: string | null;
  descriptionHtml: string | null;
  locationText: string | null;
  remote: boolean | null;
  hybrid?: boolean | null;
  countryHint?: string | null;
  city?: string | null;
  employmentTypeText?: string | null;
  seniorityText?: string | null;
  industry?: string | null;
  tags?: string[];
  salary?: { min: number | null; max: number | null; currency: string | null; period: PayPeriod | null } | null;
  publishedAt: string | null;
  expiresAt?: string | null;
  originalUrl: string;
  applyUrl: string;
  raw: unknown;
};

/** The payload sent to the `ingest_batch` database function. */
export type IngestItem = {
  external_id: string;
  external_url: string;
  content_hash: string;
  raw: unknown;
  opportunity: {
    category: Category;
    title: string;
    description: string | null;
    organisation_name: string | null;
    country: string | null;
    city: string | null;
    location_text: string | null;
    arrangement: Arrangement;
    industry: string | null;
    original_url: string;
    apply_url: string;
    published_at: string | null;
    deadline_at: string | null;
    expires_at: string | null;
    dedupe_key: string;
  };
  employment: EmploymentDetails | null;
  contract: ContractDetails | null;
  internship: InternshipDetails | null;
  freelance: null;
  skills: string[];
};

/** `text: true` returns the body as text (for XML feeds) instead of parsed JSON. */
export type FetchJson = (url: string, init?: { method?: "GET" | "POST"; body?: unknown; headers?: Record<string, string>; text?: boolean }) => Promise<unknown>;

export type SourceAdapter = {
  key: string;
  /** True when the feed lists every open job (missing = closed). */
  completeFeed: boolean;
  /** For partial feeds: days unseen before a listing is treated as closed. */
  maxAgeDays: number;
  /** Environment variables the connector needs (API keys). Missing = skipped. */
  requiredEnv?: string[];
  /**
   * `fail` reports a problem with one board without stopping the others;
   * the run is then marked partial and nothing is expired.
   */
  fetchListings: (
    config: Record<string, unknown>,
    fetchJson: FetchJson,
    log: (msg: string) => void,
    fail?: (msg: string, boardId?: string) => void,
  ) => Promise<ParsedListing[]>;
};
