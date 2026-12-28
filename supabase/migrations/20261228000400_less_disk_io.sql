-- Less disk use. Every import run (about 20 sources, twice a day) used to
-- rewrite each job we already had, even when nothing about it changed:
-- once to note "checked again" and once to extend "proof it's still open".
-- Each rewrite touches the job row and all its indexes, which is what used
-- up the Supabase Disk IO budget.
--
-- Now:
--  * "Last checked" is refreshed at most every 2 days (was 6 hours).
--  * "Proof it's open" (2 days from when a board last listed it) is only
--    extended once less than 1 day of it is left. Boards are read twice a
--    day, so an open job never loses its proof.
--  * Jobs older than 3 weeks that a board still lists are no longer
--    reopened and closed again on every run.
--  * Job rows leave free space on each page, so small updates can be done
--    in place without rewriting the indexes.

create or replace function public.bump_proof_from_feed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.missing_since is null and exists (select 1 from public.opportunity_sources s where s.id = new.source_id and s.lists_only_open) then
    update public.opportunities o
    set open_proof_until = greatest(coalesce(o.open_proof_until, '-infinity'), new.last_seen_at + interval '2 days')
    where o.id = new.opportunity_id
      and o.status = 'active'
      and (o.open_proof_until is null or o.open_proof_until < new.last_seen_at + interval '1 day');
  end if;
  return null;
end;
$$;
revoke execute on function public.bump_proof_from_feed() from public, anon, authenticated;

create or replace function public.ingest_seen(p_source uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_unchanged integer;
  v_new jsonb;
  v_changed jsonb;
begin
  with incoming as (
    select distinct on (e ->> 'external_id') e ->> 'external_id' as external_id, e ->> 'content_hash' as content_hash
    from jsonb_array_elements(p_items) e
    where coalesce(e ->> 'external_id', '') <> ''
  ), joined as (
    select i.external_id, i.content_hash, r.id as rec_id, r.content_hash as old_hash
    from incoming i
    left join public.opportunity_source_records r on r.source_id = p_source and r.external_id = i.external_id
  ), touched as (
    -- Unchanged: seen again (this also renews "proof it's open" for live boards).
    update public.opportunity_source_records r
    set last_seen_at = now(), missing_since = null
    from joined j
    where r.id = j.rec_id and j.old_hash is not distinct from j.content_hash
    returning r.opportunity_id
  ), verified as (
    -- Rewriting every job row on every run is costly: at most every 2 days, or when it had expired.
    update public.opportunities o
    set last_verified_at = now(),
        status = case when o.status = 'expired' then 'active' else o.status end
    from touched t
    where o.id = t.opportunity_id
      and o.status <> 'removed'
      and (
        -- Expired, but only reopen it if it isn't older than 3 weeks (those stay closed).
        (o.status = 'expired' and not public.listing_is_stale(o.published_at, o.discovered_at))
        or (o.status <> 'expired' and (o.last_verified_at is null or o.last_verified_at < now() - interval '2 days'))
      )
    returning o.id
  )
  select
    (select count(*) from touched)::integer,
    coalesce((select jsonb_agg(external_id) from joined where rec_id is null), '[]'::jsonb),
    coalesce((select jsonb_agg(external_id) from joined where rec_id is not null and old_hash is distinct from content_hash), '[]'::jsonb)
  into v_unchanged, v_new, v_changed;

  -- (Postgres runs every data-changing step in a WITH, read or not.)
  return jsonb_build_object('unchanged', v_unchanged, 'new', v_new, 'changed', v_changed);
end;
$$;
revoke execute on function public.ingest_seen(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_seen(uuid, jsonb) to service_role;

alter table public.opportunities set (fillfactor = 85);
alter table public.opportunity_source_records set (fillfactor = 85);
