-- 0004 Saved opportunities, collections, applications/proposals and their events.

create table public.opportunity_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text,
  colour text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create trigger opportunity_collections_updated_at before update on public.opportunity_collections
  for each row execute function public.set_updated_at();

create table public.saved_opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  collection_id uuid references public.opportunity_collections (id) on delete set null,
  priority smallint not null default 2 check (priority between 1 and 3),
  notes text,
  follow_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, opportunity_id)
);
create index saved_opportunities_collection_idx on public.saved_opportunities (collection_id);
create trigger saved_opportunities_updated_at before update on public.saved_opportunities
  for each row execute function public.set_updated_at();

-- Statuses differ per workflow; custom_stage lets users label a sub-stage
-- without breaking analytics that rely on the fixed status set.
create or replace function public.valid_application_status(kind public.application_kind, status text)
returns boolean language sql immutable as $$
  select case kind
    when 'employment' then status in
      ('saved', 'preparing', 'applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn', 'no_response')
    when 'freelance' then status in
      ('saved', 'evaluating', 'proposal_drafting', 'proposal_submitted', 'client_engaged', 'discussion',
       'negotiation', 'awarded', 'declined', 'withdrawn', 'no_response')
  end;
$$;

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind public.application_kind not null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  saved_opportunity_id uuid references public.saved_opportunities (id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  organisation_name text,
  status text not null,
  custom_stage text check (char_length(custom_stage) <= 60),
  position integer not null default 0,
  application_url text,
  contact_name text,
  contact_email text,
  notes text,
  follow_up_at timestamptz,
  outcome text,
  -- Employment
  applied_at timestamptz,
  salary_expectation numeric(12, 2),
  salary_currency char(3),
  cv_document_version_id uuid,
  cover_letter text,
  interview_details jsonb not null default '[]'::jsonb,
  -- Freelance
  description text,
  original_budget numeric(12, 2),
  proposed_budget numeric(12, 2),
  budget_currency char(3),
  payment_model text check (payment_model in ('fixed', 'hourly')),
  estimated_duration text,
  deliverables text[] not null default '{}',
  proposal_content text,
  proposal_url text,
  proposal_submitted_at timestamptz,
  actual_revenue numeric(12, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint application_status_valid check (public.valid_application_status(kind, status))
);
create index applications_board_idx on public.applications (user_id, kind, status, position) where deleted_at is null;
create index applications_follow_up_idx on public.applications (user_id, follow_up_at) where follow_up_at is not null and deleted_at is null;
create index applications_opportunity_idx on public.applications (opportunity_id);
create trigger applications_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

-- Append-only event history.
create table public.application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  event_type text not null check (char_length(event_type) between 1 and 60),
  title text not null,
  detail text,
  from_status text,
  to_status text,
  origin text not null default 'manual' check (origin in ('manual', 'system', 'email', 'ai')),
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index application_events_timeline_idx on public.application_events (application_id, occurred_at desc);
create trigger application_events_append_only before update on public.application_events
  for each row execute function public.prevent_mutation();

-- Record creation and every status change automatically.
create or replace function public.log_application_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.application_events (application_id, user_id, event_type, title, to_status, origin)
    values (new.id, new.user_id, 'created', 'Record created', new.status, 'system');
  elsif new.status is distinct from old.status then
    insert into public.application_events (application_id, user_id, event_type, title, from_status, to_status, origin)
    values (new.id, new.user_id, 'status_changed', 'Status changed', old.status, new.status, 'system');
  end if;
  return new;
end;
$$;
create trigger applications_status_log after insert or update of status on public.applications
  for each row execute function public.log_application_status();
