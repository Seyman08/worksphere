-- 0016 Job alerts: saved searches that notify you about new matching listings.

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- The Discover page query string, e.g. "q=wordpress&work=remote".
  query text not null default '' check (char_length(query) <= 2000),
  frequency text not null default 'daily' check (frequency in ('instant', 'daily', 'weekly', 'off')),
  email_enabled boolean not null default true,
  last_checked_at timestamptz,
  last_notified_at timestamptz,
  last_match_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_searches_user on public.saved_searches (user_id, created_at desc);
create index saved_searches_due on public.saved_searches (frequency, last_checked_at) where frequency <> 'off';
create trigger saved_searches_updated before update on public.saved_searches for each row execute function public.set_updated_at();

alter table public.saved_searches enable row level security;
create policy saved_searches_own on public.saved_searches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.saved_searches to authenticated;

-- Listings already sent for a search, so nobody is alerted twice about the same job.
create table public.saved_search_hits (
  saved_search_id uuid not null references public.saved_searches (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  notified_at timestamptz not null default now(),
  primary key (saved_search_id, opportunity_id)
);
alter table public.saved_search_hits enable row level security;
revoke all on public.saved_search_hits from anon, authenticated;

-- Plan limits for alerts.
update public.subscription_plans set limits = limits || jsonb_build_object('job_alerts',
  case code when 'free' then 3 when 'pro' then 20 else 50 end);
