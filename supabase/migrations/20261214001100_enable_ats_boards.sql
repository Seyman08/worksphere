-- 0011 Enables the employer-board connectors (owner decision, 2026-12-14)
-- with a starter list of companies, and lets expiry skip boards that failed
-- to load in a run.

-- Expiry, now able to leave failed boards alone (external_id is "<board>:<job>").
drop function if exists public.expire_stale_opportunities(uuid, timestamptz, boolean, integer);

create or replace function public.expire_stale_opportunities(
  p_source uuid, p_run_started timestamptz, p_complete_feed boolean, p_max_age_days integer,
  p_skip_prefixes text[] default '{}'
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_cutoff timestamptz := case when p_complete_feed then p_run_started else now() - make_interval(days => p_max_age_days) end;
  v_count integer;
begin
  update public.opportunity_source_records r set missing_since = coalesce(r.missing_since, now())
  where r.source_id = p_source and r.last_seen_at < v_cutoff
    and not exists (select 1 from unnest(p_skip_prefixes) p where r.external_id like p || '%');

  with stale as (
    update public.opportunities o set status = 'expired'
    where o.status = 'active' and not o.is_user_submitted
      and (
        (o.expires_at is not null and o.expires_at < now())
        or (o.deadline_at is not null and o.deadline_at < now())
        or (
          exists (select 1 from public.opportunity_source_records r where r.opportunity_id = o.id and r.source_id = p_source and r.missing_since is not null)
          and not exists (select 1 from public.opportunity_source_records r where r.opportunity_id = o.id and r.missing_since is null)
        )
      )
    returning 1
  )
  select count(*) into v_count from stale;
  return v_count;
end;
$$;

revoke execute on function public.expire_stale_opportunities(uuid, timestamptz, boolean, integer, text[]) from public, anon, authenticated;
grant execute on function public.expire_stale_opportunities(uuid, timestamptz, boolean, integer, text[]) to service_role;

-- Starter companies. Add or remove entries any time; an id that no longer
-- works is reported in the sync log and skipped.
update public.opportunity_sources set status = 'active', config = '{
  "boards": [
    {"id": "stripe", "name": "Stripe"}, {"id": "airbnb", "name": "Airbnb"}, {"id": "figma", "name": "Figma"},
    {"id": "discord", "name": "Discord"}, {"id": "reddit", "name": "Reddit"}, {"id": "pinterest", "name": "Pinterest"},
    {"id": "lyft", "name": "Lyft"}, {"id": "gitlab", "name": "GitLab"}, {"id": "cloudflare", "name": "Cloudflare"},
    {"id": "datadog", "name": "Datadog"}, {"id": "anthropic", "name": "Anthropic"}, {"id": "duolingo", "name": "Duolingo"},
    {"id": "monzo", "name": "Monzo"}, {"id": "robinhood", "name": "Robinhood"}, {"id": "dropbox", "name": "Dropbox"},
    {"id": "coinbase", "name": "Coinbase"}, {"id": "asana", "name": "Asana"}, {"id": "affirm", "name": "Affirm"},
    {"id": "instacart", "name": "Instacart"}, {"id": "squarespace", "name": "Squarespace"}
  ]
}'::jsonb where key = 'greenhouse';

update public.opportunity_sources set status = 'active', config = '{
  "sites": [
    {"id": "spotify", "name": "Spotify"}, {"id": "palantir", "name": "Palantir"}, {"id": "mistral", "name": "Mistral AI"},
    {"id": "zoox", "name": "Zoox"}, {"id": "shieldai", "name": "Shield AI"}, {"id": "voleon", "name": "Voleon"}
  ]
}'::jsonb where key = 'lever';

update public.opportunity_sources set status = 'active', config = '{
  "boards": [
    {"id": "ashby", "name": "Ashby"}, {"id": "notion", "name": "Notion"}, {"id": "linear", "name": "Linear"},
    {"id": "openai", "name": "OpenAI"}, {"id": "ramp", "name": "Ramp"}, {"id": "deel", "name": "Deel"},
    {"id": "posthog", "name": "PostHog"}, {"id": "supabase", "name": "Supabase"}
  ]
}'::jsonb where key = 'ashby';

update public.opportunity_sources set status = 'active', config = '{
  "companies": [
    {"id": "BoschGroup", "name": "Bosch"}, {"id": "Visa", "name": "Visa"}, {"id": "IKEA", "name": "IKEA"}
  ]
}'::jsonb where key = 'smartrecruiters';

update public.source_permissions p set
  notes = p.notes || ' Enabled by the platform owner on 2026-12-14 for a named list of employers; every listing links to the employer''s own posting.',
  last_reviewed_at = date '2026-12-14'
from public.opportunity_sources s
where s.id = p.source_id and s.key in ('greenhouse', 'lever', 'ashby', 'smartrecruiters')
  and p.notes not like '%Enabled by the platform owner%';
