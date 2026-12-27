-- Fast saving. Most jobs a site sends on a run are ones we already have,
-- unchanged. Before, every one was sent in full (description and all) and
-- handled one by one. Now the app first sends only each job's id and
-- fingerprint: this function marks all the unchanged ones as seen in a
-- single step, and says which are new or changed, so only those are sent
-- in full to ingest_batch (new ones first).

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
    -- Rewriting every job row on every run is costly: only when it's been a while, or it had expired.
    update public.opportunities o
    set last_verified_at = now(),
        status = case when o.status = 'expired' then 'active' else o.status end
    from touched t
    where o.id = t.opportunity_id
      and (o.status = 'expired' or o.last_verified_at is null or o.last_verified_at < now() - interval '6 hours')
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
