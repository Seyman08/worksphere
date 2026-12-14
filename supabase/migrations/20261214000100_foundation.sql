-- 0001 Foundation: shared types, helpers, users, roles, plans, subscriptions.

-- gen_random_uuid() is built into Postgres 13+, so no extension is needed.

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('user', 'support', 'admin');
create type public.work_mode as enum ('employment', 'freelance', 'contract', 'multiple');
create type public.opportunity_category as enum (
  'employment', 'freelance', 'contract', 'internship',
  'graduate_programme', 'temporary', 'gig', 'consulting'
);
create type public.work_arrangement as enum ('remote', 'hybrid', 'on_site', 'unspecified');
create type public.employment_type as enum ('full_time', 'part_time', 'temporary', 'internship', 'apprenticeship', 'other');
create type public.pay_period as enum ('hour', 'day', 'week', 'month', 'year', 'project');
create type public.application_kind as enum ('employment', 'freelance');
create type public.integration_status as enum ('active', 'awaiting_authorisation', 'disabled', 'failing');
create type public.document_kind as enum ('cv', 'cover_letter', 'proposal', 'certificate', 'portfolio', 'supporting', 'other');
create type public.risk_status as enum (
  'information_available', 'verification_incomplete', 'potential_risk', 'strong_legitimacy'
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Blocks UPDATE (and optionally DELETE) on append-only tables.
create or replace function public.prevent_mutation()
returns trigger language plpgsql as $$
begin
  raise exception '% is append-only; % is not allowed', tg_table_name, lower(tg_op)
    using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- Users (application-side mirror of auth.users)
-- ---------------------------------------------------------------------------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text check (char_length(full_name) <= 200),
  primary_mode public.work_mode,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger users_updated_at before update on public.users
  for each row execute function public.set_updated_at();

create table public.user_roles (
  user_id uuid not null references public.users (id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  granted_by uuid references public.users (id) on delete set null,
  primary key (user_id, role)
);

-- Role check used by RLS. SECURITY DEFINER so policies on user_roles
-- itself do not recurse.
create or replace function public.has_role(check_role public.app_role)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = check_role
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role in ('admin', 'support')
  );
$$;

-- ---------------------------------------------------------------------------
-- Subscription plans and subscriptions
-- ---------------------------------------------------------------------------
create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  description text,
  price_monthly_minor integer not null default 0 check (price_monthly_minor >= 0),
  price_annual_minor integer not null default 0 check (price_annual_minor >= 0),
  currency char(3) not null default 'GBP',
  -- Numeric limits checked server-side, e.g. {"saved_opportunities": 50}
  limits jsonb not null default '{}'::jsonb,
  -- Feature flags checked server-side, e.g. {"ai_cv": true}
  features jsonb not null default '{}'::jsonb,
  stripe_price_monthly_id text,
  stripe_price_annual_id text,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscription_plans_updated_at before update on public.subscription_plans
  for each row execute function public.set_updated_at();

insert into public.subscription_plans (code, name, description, price_monthly_minor, price_annual_minor, limits, features, sort_order) values
  ('free', 'Free', 'Profile, basic discovery and tracking.', 0, 0,
   '{"saved_opportunities": 50, "active_applications": 25, "document_storage_mb": 50, "profile_variants": 1, "ai_generations_monthly": 0}',
   '{"ai_cv": false, "ai_proposals": false, "reminders": true, "analytics": false, "email_integrations": false, "advanced_intelligence": false}', 1),
  ('pro', 'Pro', 'Expanded discovery, AI CV and proposal help, reminders and analytics.', 900, 9000,
   '{"saved_opportunities": 1000, "active_applications": 500, "document_storage_mb": 1024, "profile_variants": 5, "ai_generations_monthly": 100}',
   '{"ai_cv": true, "ai_proposals": true, "reminders": true, "analytics": true, "email_integrations": false, "advanced_intelligence": false}', 2),
  ('premium', 'Premium', 'Advanced AI, intelligence, analytics and integrations.', 1900, 19000,
   '{"saved_opportunities": 10000, "active_applications": 5000, "document_storage_mb": 10240, "profile_variants": 20, "ai_generations_monthly": 1000}',
   '{"ai_cv": true, "ai_proposals": true, "reminders": true, "analytics": true, "email_integrations": true, "advanced_intelligence": true}', 3);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  plan_id uuid not null references public.subscription_plans (id),
  status text not null default 'active'
    check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid')),
  billing_interval text check (billing_interval in ('month', 'year')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  provider text check (provider in ('stripe', 'paystack', 'manual')),
  provider_customer_id text,
  provider_subscription_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscriptions_plan_idx on public.subscriptions (plan_id);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();
