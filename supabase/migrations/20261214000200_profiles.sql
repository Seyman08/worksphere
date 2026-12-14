-- 0002 Universal professional profile.

create table public.candidate_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  headline text check (char_length(headline) <= 200),
  photo_path text,
  phone text check (char_length(phone) <= 40),
  country char(2),
  city text,
  location_text text,
  time_zone text,
  summary text check (char_length(summary) <= 5000),
  employment_status text check (employment_status in
    ('employed', 'unemployed', 'self_employed', 'student', 'freelancing', 'other')),
  preferred_titles text[] not null default '{}',
  industries text[] not null default '{}',
  career_level text check (career_level in
    ('entry', 'junior', 'mid', 'senior', 'lead', 'principal', 'executive')),
  years_experience numeric(4, 1) check (years_experience >= 0 and years_experience <= 70),
  preferred_employment_types public.employment_type[] not null default '{}',
  preferred_arrangements public.work_arrangement[] not null default '{}',
  desired_locations text[] not null default '{}',
  salary_min numeric(12, 2) check (salary_min >= 0),
  salary_max numeric(12, 2) check (salary_max >= 0),
  salary_currency char(3),
  salary_period public.pay_period,
  hourly_rate_min numeric(10, 2) check (hourly_rate_min >= 0),
  availability text,
  available_from date,
  notice_period text,
  willing_to_relocate boolean,
  work_authorisation text,
  needs_sponsorship boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint salary_range_valid check (salary_min is null or salary_max is null or salary_min <= salary_max)
);
create trigger candidate_profiles_updated_at before update on public.candidate_profiles
  for each row execute function public.set_updated_at();

-- Shared skill vocabulary (normalised so "React.js" and "react.js" collapse).
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null unique,
  category text not null default 'technical' check (category in ('technical', 'soft', 'industry', 'language', 'tool')),
  created_at timestamptz not null default now()
);

create table public.profile_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete restrict,
  proficiency smallint check (proficiency between 1 and 5),
  years_experience numeric(4, 1) check (years_experience >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, skill_id)
);
create index profile_skills_skill_idx on public.profile_skills (skill_id);

create table public.work_experiences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organisation text not null,
  job_title text not null,
  employment_type public.employment_type,
  is_freelance boolean not null default false,
  location_text text,
  start_date date not null,
  end_date date,
  is_current boolean not null default false,
  responsibilities text,
  achievements text[] not null default '{}',
  skills_used text[] not null default '{}',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint work_dates_valid check (end_date is null or end_date >= start_date),
  constraint work_current_valid check (not (is_current and end_date is not null))
);
create index work_experiences_user_idx on public.work_experiences (user_id, start_date desc);
create trigger work_experiences_updated_at before update on public.work_experiences
  for each row execute function public.set_updated_at();

create table public.educations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  institution text not null,
  qualification text not null,
  field_of_study text,
  start_date date,
  completion_date date,
  is_current boolean not null default false,
  grade text,
  coursework text[] not null default '{}',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint education_dates_valid check (completion_date is null or start_date is null or completion_date >= start_date)
);
create index educations_user_idx on public.educations (user_id);
create trigger educations_updated_at before update on public.educations
  for each row execute function public.set_updated_at();

create table public.certifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null,
  issuer text,
  issue_date date,
  expiry_date date,
  credential_id text,
  credential_url text check (credential_url is null or credential_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cert_dates_valid check (expiry_date is null or issue_date is null or expiry_date >= issue_date)
);
create index certifications_user_idx on public.certifications (user_id);
create trigger certifications_updated_at before update on public.certifications
  for each row execute function public.set_updated_at();

create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null,
  description text,
  role text,
  technologies text[] not null default '{}',
  project_url text check (project_url is null or project_url ~* '^https?://'),
  repository_url text check (repository_url is null or repository_url ~* '^https?://'),
  link_type text check (link_type in ('website', 'github', 'behance', 'dribbble', 'other')),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index portfolio_items_user_idx on public.portfolio_items (user_id);
create trigger portfolio_items_updated_at before update on public.portfolio_items
  for each row execute function public.set_updated_at();

-- A variant selects and re-words parts of the base profile without copying it.
create table public.profile_variants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null,
  target_role text,
  headline_override text,
  summary_override text,
  included_experience_ids uuid[] not null default '{}',
  included_skill_ids uuid[] not null default '{}',
  included_education_ids uuid[] not null default '{}',
  included_portfolio_ids uuid[] not null default '{}',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create unique index profile_variants_one_default on public.profile_variants (user_id) where is_default;
create trigger profile_variants_updated_at before update on public.profile_variants
  for each row execute function public.set_updated_at();
