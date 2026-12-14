-- 0003 Opportunity sources, canonical opportunities and type-specific details.

create table public.opportunity_sources (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  kind text not null check (kind in ('public_feed', 'public_api', 'ats_board', 'commercial_api', 'partner', 'user_submitted')),
  homepage_url text,
  status public.integration_status not null default 'awaiting_authorisation',
  -- Non-secret connector settings (board tokens, company slugs, poll interval).
  config jsonb not null default '{}'::jsonb,
  poll_interval_minutes integer not null default 360 check (poll_interval_minutes >= 15),
  last_synced_at timestamptz,
  last_success_at timestamptz,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger opportunity_sources_updated_at before update on public.opportunity_sources
  for each row execute function public.set_updated_at();

-- Compliance record per source, as required before activation.
create table public.source_permissions (
  source_id uuid primary key references public.opportunity_sources (id) on delete cascade,
  access_method text not null,
  requirements text,
  commercial_use_permitted boolean,
  redistribution_permitted boolean,
  attribution_requirements text,
  rate_limits text,
  data_retention text,
  geographic_coverage text,
  application_destination text,
  terms_url text,
  last_reviewed_at date,
  reviewed_by uuid references public.users (id) on delete set null,
  notes text,
  updated_at timestamptz not null default now()
);
create trigger source_permissions_updated_at before update on public.source_permissions
  for each row execute function public.set_updated_at();

create table public.source_sync_logs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.opportunity_sources (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'partial', 'failed')),
  fetched_count integer not null default 0,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  duplicate_count integer not null default 0,
  invalid_count integer not null default 0,
  expired_count integer not null default 0,
  error_message text,
  error_details jsonb
);
create index source_sync_logs_source_idx on public.source_sync_logs (source_id, started_at desc);

create table public.organisation_records (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  website text,
  domain text,
  industry text,
  headquarters text,
  description text,
  company_size text,
  -- Only set by a documented verification process; never inferred.
  verified_at timestamptz,
  verification_method text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index organisation_records_identity on public.organisation_records (normalized_name, coalesce(domain, ''));
create trigger organisation_records_updated_at before update on public.organisation_records
  for each row execute function public.set_updated_at();

create table public.client_records (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.opportunity_sources (id) on delete cascade,
  external_client_id text not null,
  display_name text,
  country text,
  -- Null means the source did not supply it, not "false".
  payment_verified boolean,
  identity_verified boolean,
  total_spent numeric(14, 2),
  total_spent_currency char(3),
  hires_count integer,
  review_count integer,
  average_rating numeric(3, 2),
  member_since date,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, external_client_id)
);
create trigger client_records_updated_at before update on public.client_records
  for each row execute function public.set_updated_at();

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  category public.opportunity_category not null,
  title text not null check (char_length(title) between 1 and 300),
  description text,
  responsibilities text[] not null default '{}',
  requirements text[] not null default '{}',
  application_instructions text,
  organisation_id uuid references public.organisation_records (id) on delete set null,
  organisation_name text,
  client_id uuid references public.client_records (id) on delete set null,
  country char(2),
  city text,
  location_text text,
  arrangement public.work_arrangement not null default 'unspecified',
  industry text,
  original_url text check (original_url is null or original_url ~* '^https?://'),
  apply_url text check (apply_url is null or apply_url ~* '^https?://'),
  primary_source_id uuid references public.opportunity_sources (id) on delete set null,
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  deadline_at timestamptz,
  expires_at timestamptz,
  last_verified_at timestamptz,
  status text not null default 'active' check (status in ('active', 'expired', 'removed', 'pending_review')),
  -- Stable hash of normalised title + organisation + location, used for dedupe.
  dedupe_key text not null,
  is_user_submitted boolean not null default false,
  submitted_by uuid references public.users (id) on delete set null,
  risk_status public.risk_status not null default 'verification_incomplete',
  risk_evidence jsonb not null default '[]'::jsonb,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(organisation_name, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_submission_owner check (not is_user_submitted or submitted_by is not null)
);
create unique index opportunities_dedupe on public.opportunities (dedupe_key) where not is_user_submitted;
create index opportunities_feed_idx on public.opportunities (status, category, published_at desc);
create index opportunities_discovered_idx on public.opportunities (discovered_at desc);
create index opportunities_country_idx on public.opportunities (country, arrangement);
create index opportunities_search_idx on public.opportunities using gin (search_vector);
create index opportunities_submitter_idx on public.opportunities (submitted_by) where is_user_submitted;
create trigger opportunities_updated_at before update on public.opportunities
  for each row execute function public.set_updated_at();

create table public.employment_details (
  opportunity_id uuid primary key references public.opportunities (id) on delete cascade,
  employment_type public.employment_type,
  salary_min numeric(12, 2),
  salary_max numeric(12, 2),
  salary_currency char(3),
  salary_period public.pay_period,
  seniority text,
  experience_years_min numeric(4, 1),
  experience_years_max numeric(4, 1),
  education_requirement text,
  sponsorship_available boolean,
  benefits text[] not null default '{}',
  constraint employment_salary_valid check (salary_min is null or salary_max is null or salary_min <= salary_max)
);

create table public.freelance_details (
  opportunity_id uuid primary key references public.opportunities (id) on delete cascade,
  payment_model text check (payment_model in ('fixed', 'hourly')),
  budget_min numeric(12, 2),
  budget_max numeric(12, 2),
  hourly_min numeric(10, 2),
  hourly_max numeric(10, 2),
  currency char(3),
  estimated_duration text,
  weekly_hours text,
  deliverables text[] not null default '{}',
  required_experience text,
  proposal_requirements text,
  proposals_count integer,
  constraint freelance_budget_valid check (budget_min is null or budget_max is null or budget_min <= budget_max),
  constraint freelance_hourly_valid check (hourly_min is null or hourly_max is null or hourly_min <= hourly_max)
);

create table public.contract_details (
  opportunity_id uuid primary key references public.opportunities (id) on delete cascade,
  contract_type text check (contract_type in ('fixed_term', 'day_rate', 'outside_ir35', 'inside_ir35', 'corp_to_corp', 'other')),
  duration_text text,
  duration_months numeric(5, 1),
  rate_min numeric(12, 2),
  rate_max numeric(12, 2),
  rate_currency char(3),
  rate_period public.pay_period,
  renewal_possible boolean,
  constraint contract_rate_valid check (rate_min is null or rate_max is null or rate_min <= rate_max)
);

create table public.internship_details (
  opportunity_id uuid primary key references public.opportunities (id) on delete cascade,
  programme_type text check (programme_type in ('internship', 'placement', 'graduate_scheme', 'apprenticeship', 'trainee')),
  duration_text text,
  programme_start date,
  stipend_min numeric(12, 2),
  stipend_max numeric(12, 2),
  stipend_currency char(3),
  stipend_period public.pay_period,
  eligibility text,
  cohort_size integer
);

-- Original payload from each source, kept alongside the canonical record.
create table public.opportunity_source_records (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  source_id uuid not null references public.opportunity_sources (id) on delete cascade,
  external_id text not null,
  external_url text,
  raw_payload jsonb not null,
  content_hash text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source_id, external_id)
);
create index opportunity_source_records_opp_idx on public.opportunity_source_records (opportunity_id);

create table public.opportunity_skills (
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete restrict,
  is_required boolean not null default true,
  primary key (opportunity_id, skill_id)
);
create index opportunity_skills_skill_idx on public.opportunity_skills (skill_id);

create table public.opportunity_reports (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  user_id uuid references public.users (id) on delete set null,
  reason text not null check (reason in ('scam', 'upfront_fee', 'expired', 'duplicate', 'misleading', 'inappropriate', 'other')),
  details text check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'actioned', 'dismissed')),
  resolved_by uuid references public.users (id) on delete set null,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now()
);
create unique index opportunity_reports_one_open on public.opportunity_reports (opportunity_id, user_id) where status = 'open';
create index opportunity_reports_status_idx on public.opportunity_reports (status, created_at);
