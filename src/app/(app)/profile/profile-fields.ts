import { opts, type FieldDef, type Option } from "@/components/forms/field-config";
import {
  ARRANGEMENTS,
  CAREER_LEVELS,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_TYPES,
  LINK_TYPES,
  PAY_PERIODS,
  type RecordKind,
} from "@/lib/validation/profile";

export const CURRENCIES: Option[] = [
  "GBP", "USD", "EUR", "NGN", "CAD", "AUD", "NZD", "INR", "ZAR", "KES", "GHS", "EGP", "AED", "SAR",
  "CHF", "SEK", "NOK", "DKK", "PLN", "JPY", "SGD", "HKD", "CNY", "BRL", "MXN",
].map((c) => ({ value: c, label: c }));

const EMPLOYMENT_TYPE_LABELS = { full_time: "Full-time", part_time: "Part-time" };

export function personalFields(countries: Option[], timeZones: Option[]): FieldDef[] {
  return [
    { name: "headline", label: "Professional headline", type: "text", wide: true, placeholder: "Frontend developer, React and TypeScript" },
    { name: "phone", label: "Phone", type: "tel", placeholder: "+44 7700 900000" },
    { name: "country", label: "Country", type: "select", options: countries },
    { name: "city", label: "City", type: "text" },
    { name: "time_zone", label: "Time zone", type: "select", options: timeZones },
    { name: "location_text", label: "Location (as shown on your CV)", type: "text", wide: true, placeholder: "Manchester, UK (open to remote)" },
    { name: "summary", label: "Professional summary", type: "textarea", rows: 6, hint: "A few sentences about what you do and what you're looking for. Used in CVs and proposals." },
  ];
}

export const professionalFields: FieldDef[] = [
  { name: "employment_status", label: "Current status", type: "select", options: opts(EMPLOYMENT_STATUSES) },
  { name: "career_level", label: "Career level", type: "select", options: opts(CAREER_LEVELS) },
  { name: "years_experience", label: "Years of experience", type: "number", step: "0.5" },
  { name: "preferred_titles", label: "Job titles you're targeting", type: "list" },
  { name: "industries", label: "Industries", type: "list", wide: true },
  { name: "preferred_employment_types", label: "Types of work", type: "multicheck", options: opts(EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_LABELS) },
  { name: "preferred_arrangements", label: "Ways of working", type: "multicheck", options: opts(ARRANGEMENTS, { on_site: "On-site" }) },
  { name: "desired_locations", label: "Locations you'd work in", type: "list", wide: true },
  { name: "salary_min", label: "Salary expectation: minimum", type: "number" },
  { name: "salary_max", label: "Salary expectation: maximum", type: "number" },
  { name: "salary_currency", label: "Currency", type: "select", options: CURRENCIES },
  { name: "salary_period", label: "Per", type: "select", options: opts(PAY_PERIODS) },
  { name: "hourly_rate_min", label: "Minimum freelance hourly rate", type: "number", hint: "In the currency above." },
  { name: "availability", label: "Availability", type: "text", placeholder: "Full-time, or 20 hours a week" },
  { name: "available_from", label: "Available from", type: "date" },
  { name: "notice_period", label: "Notice period", type: "text", placeholder: "1 month" },
  { name: "willing_to_relocate", label: "Willing to relocate?", type: "tribool" },
  { name: "needs_sponsorship", label: "Need visa sponsorship?", type: "tribool" },
  { name: "work_authorisation", label: "Right to work", type: "text", wide: true, placeholder: "e.g. Full right to work in the UK; Nigerian citizen" },
];

export const RECORD_FIELDS: Record<RecordKind, FieldDef[]> = {
  experience: [
    { name: "job_title", label: "Job title", type: "text" },
    { name: "organisation", label: "Organisation or client", type: "text" },
    { name: "employment_type", label: "Type", type: "select", options: opts(EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_LABELS) },
    { name: "location_text", label: "Location", type: "text" },
    { name: "start_date", label: "Start date", type: "date" },
    { name: "end_date", label: "End date", type: "date" },
    { name: "is_current", label: "I currently work here", type: "checkbox" },
    { name: "is_freelance", label: "This was freelance or contract work", type: "checkbox" },
    { name: "responsibilities", label: "What you did", type: "textarea", rows: 4 },
    { name: "achievements", label: "Achievements", type: "lines", rows: 4, hint: "One per line. Include numbers where you can, e.g. 'Cut page load time by 40%'." },
    { name: "skills_used", label: "Skills and tools used", type: "list", wide: true },
  ],
  education: [
    { name: "institution", label: "Institution", type: "text" },
    { name: "qualification", label: "Qualification", type: "text", placeholder: "BSc, MSc, HND, WAEC…" },
    { name: "field_of_study", label: "Field of study", type: "text" },
    { name: "grade", label: "Grade or classification", type: "text", placeholder: "2:1, First Class, Distinction" },
    { name: "start_date", label: "Start date", type: "date" },
    { name: "completion_date", label: "Completion date (or expected)", type: "date" },
    { name: "is_current", label: "I'm currently studying this", type: "checkbox" },
    { name: "coursework", label: "Relevant modules or coursework", type: "list", wide: true },
  ],
  certification: [
    { name: "name", label: "Certification", type: "text" },
    { name: "issuer", label: "Issued by", type: "text" },
    { name: "issue_date", label: "Issue date", type: "date" },
    { name: "expiry_date", label: "Expiry date", type: "date", hint: "Leave blank if it doesn't expire." },
    { name: "credential_id", label: "Credential ID", type: "text" },
    { name: "credential_url", label: "Credential link", type: "url", placeholder: "https://" },
  ],
  portfolio: [
    { name: "title", label: "Project title", type: "text" },
    { name: "role", label: "Your role", type: "text" },
    { name: "description", label: "Description", type: "textarea", rows: 4 },
    { name: "technologies", label: "Skills and tools", type: "list", wide: true },
    { name: "project_url", label: "Project link", type: "url", placeholder: "https://" },
    { name: "repository_url", label: "Code / source link", type: "url", placeholder: "https://github.com/…" },
    { name: "link_type", label: "Link type", type: "select", options: opts(LINK_TYPES, { github: "GitHub" }) },
  ],
};

export const RECORD_META: Record<RecordKind, { title: string; description: string; addLabel: string; empty: string }> = {
  experience: {
    title: "Work experience",
    description: "Jobs, freelance work, placements and volunteering.",
    addLabel: "Add experience",
    empty: "No experience added yet. Include part-time, freelance and volunteer roles too.",
  },
  education: { title: "Education", description: "Degrees, diplomas and school qualifications.", addLabel: "Add education", empty: "No education added yet." },
  certification: { title: "Certifications", description: "Licences, courses and professional certificates.", addLabel: "Add certification", empty: "No certifications added yet." },
  portfolio: { title: "Portfolio", description: "Projects that show your work.", addLabel: "Add project", empty: "No projects added yet." },
};
