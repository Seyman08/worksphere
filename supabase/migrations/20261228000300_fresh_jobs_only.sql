-- Only fresh jobs: anything posted more than 3 weeks ago is closed, everywhere
-- (Discover, Home, alerts, the public job pages, the sitemap). "Posted" is the
-- date the job site gives, or the day we first found it when there isn't one.
-- Jobs posted on Worksphere and ones people add themselves keep their own rules.

create or replace function public.listing_is_stale(p_published timestamptz, p_discovered timestamptz)
returns boolean language sql immutable as $$
  select coalesce(p_published, p_discovered) < now() - interval '21 days'
$$;

-- New and updated listings: a job board re-listing an old job doesn't bring it back.
create or replace function public.close_stale_listing() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'active' and not new.is_user_submitted
     and coalesce(new.published_at, new.discovered_at) < now() - interval '21 days'
     and not exists (select 1 from public.opportunity_sources s where s.id = new.primary_source_id and s.key = 'worksphere') then
    new.status := 'expired';
  end if;
  return new;
end;
$$;

drop trigger if exists close_stale_listing on public.opportunities;
create trigger close_stale_listing before insert or update on public.opportunities
  for each row execute function public.close_stale_listing();

-- Finds old open jobs quickly.
create index if not exists opportunities_active_posted_idx
  on public.opportunities ((coalesce(published_at, discovered_at))) where status = 'active';

-- Jobs that turn 3 weeks old while listed are closed by the daily jobs run, a
-- batch at a time (one big update would run past the database's time limit).
create or replace function public.expire_stale_listings(p_limit integer default 1000) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.opportunities o
     set status = 'expired'
   where o.id in (
     select x.id from public.opportunities x
      where x.status = 'active' and not x.is_user_submitted
        and coalesce(x.published_at, x.discovered_at) < now() - interval '21 days'
        and not exists (select 1 from public.opportunity_sources s where s.id = x.primary_source_id and s.key = 'worksphere')
      limit least(greatest(coalesce(p_limit, 1000), 1), 5000));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.expire_stale_listings(integer) from public, anon, authenticated;
grant execute on function public.expire_stale_listings(integer) to service_role;
