-- Keeps the database inside the free plan's 0.5 GB.

-- 1. Each job site's whole original reply is no longer kept (nothing reads it,
--    and it stored every description a second time).
update public.opportunity_source_records set raw_payload = '{}'::jsonb where raw_payload <> '{}'::jsonb;

-- 2. Regular clean-up: jobs closed for two weeks that nobody saved, applied to
--    or asked AI about, and old run logs. Search never shows these jobs anyway.
create or replace function public.prune_old_data(p_limit integer default 5000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_jobs integer;
  v_sync integer;
  v_jobs_logs integer;
begin
  with gone as (
    select o.id from public.opportunities o
    where not o.is_user_submitted
      and o.submitted_by is null
      and (o.status in ('expired', 'removed') or coalesce(o.open_proof_until, o.discovered_at) < now() - interval '14 days')
      and o.updated_at < now() - interval '14 days'
      and not exists (select 1 from public.applications x where x.opportunity_id = o.id)
      and not exists (select 1 from public.saved_opportunities x where x.opportunity_id = o.id)
      and not exists (select 1 from public.outbound_applies x where x.opportunity_id = o.id)
      and not exists (select 1 from public.ai_generations x where x.opportunity_id = o.id)
      and not exists (select 1 from public.job_posts x where x.opportunity_id = o.id)
      and not exists (select 1 from public.opportunity_reports x where x.opportunity_id = o.id)
    limit greatest(coalesce(p_limit, 5000), 1)
  )
  delete from public.opportunities o using gone where o.id = gone.id;
  get diagnostics v_jobs = row_count;

  delete from public.source_sync_logs where started_at < now() - interval '30 days';
  get diagnostics v_sync = row_count;
  delete from public.background_job_logs where coalesce(started_at, queued_at) < now() - interval '30 days';
  get diagnostics v_jobs_logs = row_count;

  return jsonb_build_object('jobs', v_jobs, 'sync_logs', v_sync, 'job_logs', v_jobs_logs);
end;
$$;
revoke all on function public.prune_old_data(integer) from public, anon, authenticated;
grant execute on function public.prune_old_data(integer) to service_role;

-- First clean-up now.
select public.prune_old_data(20000);
