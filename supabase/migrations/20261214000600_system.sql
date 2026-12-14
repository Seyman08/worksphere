-- 0006 Audit, activity, background jobs, and new-user provisioning.

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  -- No FK: audit entries must outlive the account that caused them.
  actor_id uuid,
  action text not null,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function public.prevent_mutation();

create table public.user_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index user_activity_user_idx on public.user_activity (user_id, created_at desc);

create table public.background_job_logs (
  id uuid primary key default gen_random_uuid(),
  queue text not null,
  job_name text not null,
  job_id text,
  idempotency_key text,
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed', 'retrying', 'dead')),
  attempts integer not null default 0,
  payload jsonb,
  result jsonb,
  error_message text,
  queued_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index background_job_logs_status_idx on public.background_job_logs (queue, status, queued_at desc);
create unique index background_job_logs_idem on public.background_job_logs (queue, idempotency_key) where idempotency_key is not null;

-- Provision app rows when Supabase Auth creates a user.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  free_plan uuid;
begin
  insert into public.users (id, email, full_name)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'full_name', ''));

  insert into public.user_roles (user_id, role) values (new.id, 'user');
  insert into public.candidate_profiles (user_id) values (new.id);
  insert into public.notification_preferences (user_id) values (new.id);

  select id into free_plan from public.subscription_plans where code = 'free';
  if free_plan is not null then
    insert into public.subscriptions (user_id, plan_id, status, provider)
    values (new.id, free_plan, 'active', 'manual');
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Keep email in sync when the user changes it in Auth.
create or replace function public.handle_auth_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.users set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_auth_user_email_change();
