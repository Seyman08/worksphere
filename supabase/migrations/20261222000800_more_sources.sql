-- 0027 More job sources: Himalayas (free public remote-jobs API) and Workable
-- company boards, plus finding company job boards automatically from the
-- links in jobs we already have.

insert into public.opportunity_sources (key, name, kind, homepage_url, status, poll_interval_minutes, config) values
  ('himalayas', 'Himalayas', 'public_api', 'https://himalayas.app', 'active', 1380, '{}'),
  ('workable', 'Workable job boards', 'ats_board', 'https://www.workable.com', 'active', 360, '{"accounts": []}')
on conflict (key) do update set name = excluded.name, kind = excluded.kind, homepage_url = excluded.homepage_url;

insert into public.source_permissions (
  source_id, access_method, requirements, commercial_use_permitted, redistribution_permitted,
  attribution_requirements, rate_limits, data_retention, geographic_coverage, application_destination,
  terms_url, last_reviewed_at, notes
)
select s.id, v.access_method, v.requirements, v.commercial, v.redistribution, v.attribution, v.rate_limits,
       v.retention, v.coverage, v.destination, v.terms_url, date '2026-12-22', v.notes
from (values
  ('himalayas', 'Public JSON API: GET https://himalayas.app/jobs/api and /jobs/api/search', 'No key needed (optional free key raises limits).',
   true, false,
   'Show a visible link to himalayas.app saying the data comes from Himalayas. Apply buttons must use applicationLink.',
   'Shared public allowance without a key; data refreshes every 24 hours, so poll at most daily.',
   'Not specified.', 'Worldwide, remote roles only.', 'Himalayas application link', 'https://himalayas.app/terms#api',
   'Allowed on our own site/app without asking. Do not pass the jobs on to other job boards, Google Jobs or LinkedIn (no JobPosting structured data for these). Do not scrape their job pages.'),
  ('workable', 'Public widget API: GET https://apply.workable.com/api/v1/widget/accounts/{slug}?details=true', 'No key; one call per employer account.',
   null, null,
   'Link to the employer''s Workable posting.', 'Not published.', 'Not specified.',
   'Per employer.', 'Employer Workable page', 'https://help.workable.com/hc/en-us/articles/115012771647',
   'Public endpoint Workable documents for showing an employer''s published jobs. Same basis as the other employer-board connectors (owner decision 2026-12-14).')
) as v(key, access_method, requirements, commercial, redistribution, attribution, rate_limits, retention, coverage, destination, terms_url, notes)
join public.opportunity_sources s on s.key = v.key
on conflict (source_id) do nothing;

-- Their feeds only list open jobs, so being in today's feed is the proof.
update public.opportunity_sources set lists_only_open = true where key in ('workable', 'himalayas');

-- Company job boards named in the links of jobs we already have
-- (e.g. a job site's listing that applies on boards.greenhouse.io/acme).
create or replace function public.discover_ats_boards(p_since timestamptz default now() - interval '45 days')
returns table (ats text, board text, seen integer)
language sql stable security definer set search_path = '' as $$
  with src as (
    select concat_ws(' ', o.original_url, o.apply_url, left(o.description, 20000)) as t
    from public.opportunities o
    where o.discovered_at >= p_since and o.submitted_by is null
  ), found as (
    select 'greenhouse' as ats, lower(m[1]) as board from src, regexp_matches(t, '(?:boards|job-boards)\.greenhouse\.io/([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'greenhouse', lower(m[1]) from src, regexp_matches(t, 'greenhouse\.io/embed/job_(?:app|board)\?for=([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'lever', lower(m[1]) from src, regexp_matches(t, '//jobs\.lever\.co/([A-Za-z0-9_.-]{2,60})', 'g') m
    union all
    select 'ashby', m[1] from src, regexp_matches(t, 'jobs\.ashbyhq\.com/([A-Za-z0-9_.-]{2,60})', 'g') m
    union all
    select 'workable', lower(m[1]) from src, regexp_matches(t, 'apply\.workable\.com/([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'smartrecruiters', m[1] from src, regexp_matches(t, '(?:jobs|careers)\.smartrecruiters\.com/([A-Za-z0-9_-]{2,60})', 'g') m
  )
  select ats, board, count(*)::integer as seen
  from found
  where board !~* '^(embed|api|jobs|j|careers|v1|widget|apply|static|assets|oauth|login|search|en|en-us|en-gb)$'
  group by ats, board
  order by count(*) desc;
$$;
revoke execute on function public.discover_ats_boards(timestamptz) from public, anon, authenticated;
grant execute on function public.discover_ats_boards(timestamptz) to service_role;


-- Head start for company boards: well-known employers with public boards.
-- Ones that don't work are reported in the sync log and skipped.
create or replace function pg_temp.add_boards(p_key text, p_field text, p_ids text[]) returns void language sql as $$
  update public.opportunity_sources s
  set config = jsonb_set(coalesce(s.config, '{}'::jsonb), array[p_field],
    coalesce(s.config -> p_field, '[]'::jsonb) || coalesce((
      select jsonb_agg(jsonb_build_object('id', i))
      from unnest(p_ids) i
      where not exists (select 1 from jsonb_array_elements(coalesce(s.config -> p_field, '[]'::jsonb)) e where lower(coalesce(e ->> 'id', e #>> '{}')) = lower(i))
    ), '[]'::jsonb))
  where s.key = p_key;
$$;
select pg_temp.add_boards('greenhouse', 'boards', array['databricks', 'elastic', 'twitch', 'roblox', 'brex', 'mongodb', 'okta', 'samsara', 'toast', 'peloton', 'vercel', 'webflow', 'intercom', 'deliveroo', 'gocardless', 'checkoutcom', 'skyscanner', 'grammarly', 'hashicorp', 'newrelic', 'twilio', 'wayfair', 'etsy', 'carta', 'chime', 'nubank', 'flexport', 'faire', 'benchling', 'gemini', 'scaleai', 'appliedintuition', 'cockroachlabs', 'sofi', 'zillow', 'lattice', 'gusto', 'mercury', 'doordashusa', 'thumbtack', 'nerdwallet', 'coursera', 'udemy', 'pagerduty', 'amplitude', 'mixpanel', 'algolia', 'contentful', 'bitly', 'hellofresh', 'n26', 'revolut', 'tide', 'trustpilot', 'depop', 'zopa', 'starlingbank']);
select pg_temp.add_boards('lever', 'sites', array['plaid', 'netlify', 'wealthsimple', 'ro', 'kpmg-uk', 'outreach']);
select pg_temp.add_boards('ashby', 'boards', array['ramp', 'notion', 'linear', 'openai', 'supabase', 'posthog', 'vanta', 'deel', 'retool', 'cursor', 'perplexity', 'elevenlabs', 'synthesia', 'runway']);
update public.opportunity_sources set status = 'active' where key = 'ashby' and status = 'awaiting_authorisation';
