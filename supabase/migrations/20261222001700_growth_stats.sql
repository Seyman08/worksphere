-- Growth numbers for Admin: who signed up, how far they got, and who comes back.

-- When someone last opened the app (updated at most once an hour).
alter table public.users add column if not exists last_seen_at timestamptz;
alter table public.users alter column last_seen_at set default now();

-- Start from what we already know: their latest action, or when they joined.
update public.users u
set last_seen_at = coalesce((select max(a.created_at) from public.user_activity a where a.user_id = u.id), u.created_at)
where u.last_seen_at is null;

create index if not exists users_last_seen on public.users (last_seen_at desc) where deleted_at is null;

create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = '' as $$
  update public.users
  set last_seen_at = now()
  where id = auth.uid()
    and (last_seen_at is null or last_seen_at < now() - interval '1 hour');
$$;
revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;

-- One call for the whole Growth section. Admin (service role) only.
create or replace function public.admin_growth_stats()
returns jsonb language sql stable security definer set search_path = '' as $$
  with people as (
    select id, created_at, onboarding_completed_at, last_seen_at from public.users where deleted_at is null
  )
  select jsonb_build_object(
    'users', (select count(*) from people),
    'onboarded', (select count(*) from people where onboarding_completed_at is not null),
    'with_cv', (select count(distinct d.user_id) from public.documents d join people p on p.id = d.user_id where d.kind = 'cv'),
    'saved_a_job', (select count(distinct s.user_id) from public.saved_opportunities s join people p on p.id = s.user_id),
    'applied', (select count(distinct a.user_id) from public.applications a join people p on p.id = a.user_id),
    'used_ai', (select count(distinct g.user_id) from public.ai_generations g join people p on p.id = g.user_id),
    'active_today', (select count(*) from people where last_seen_at > now() - interval '1 day'),
    'active_7d', (select count(*) from people where last_seen_at > now() - interval '7 days'),
    'active_30d', (select count(*) from people where last_seen_at > now() - interval '30 days'),
    -- Came back: seen again at least a day after joining.
    'returned', (select count(*) from people where last_seen_at > created_at + interval '1 day'),
    'joined_over_a_day_ago', (select count(*) from people where created_at < now() - interval '1 day'),
    'applications', (select count(*) from public.applications),
    'apply_clicks_7d', (select count(*) from public.outbound_applies where clicked_at > now() - interval '7 days'),
    'invited', (select count(*) from public.referrals where referred_by is not null),
    'signups_by_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'n', coalesce(c.n, 0)) order by d.day), '[]'::jsonb)
      from generate_series((now() at time zone 'Africa/Lagos')::date - 13, (now() at time zone 'Africa/Lagos')::date, interval '1 day') as d(day)
      left join (
        select (created_at at time zone 'Africa/Lagos')::date as day, count(*) as n from people group by 1
      ) c on c.day = d.day::date
    )
  );
$$;
revoke all on function public.admin_growth_stats() from public, anon, authenticated;
grant execute on function public.admin_growth_stats() to service_role;
