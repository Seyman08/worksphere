-- 0034 More sources: Recruitee, Personio and Breezy HR company boards (found
-- automatically, like the others) and USAJOBS (US government jobs; needs a
-- free key and the email it was registered with).

insert into public.opportunity_sources (key, name, kind, homepage_url, status, poll_interval_minutes, config) values
  ('recruitee', 'Recruitee job boards', 'ats_board', 'https://recruitee.com', 'active', 360, '{"companies": []}'),
  ('personio', 'Personio job boards', 'ats_board', 'https://www.personio.com', 'active', 360, '{"companies": []}'),
  ('breezy', 'Breezy HR job boards', 'ats_board', 'https://breezy.hr', 'active', 360, '{"companies": []}'),
  ('usajobs', 'USAJOBS', 'public_api', 'https://www.usajobs.gov', 'active', 720, '{}')
on conflict (key) do update set name = excluded.name, kind = excluded.kind, homepage_url = excluded.homepage_url;

insert into public.source_permissions (
  source_id, access_method, requirements, commercial_use_permitted, redistribution_permitted,
  attribution_requirements, rate_limits, data_retention, geographic_coverage, application_destination,
  terms_url, last_reviewed_at, notes
)
select s.id, v.access_method, v.requirements, v.commercial, v.redistribution, v.attribution, v.rate_limits,
       v.retention, v.coverage, v.destination, v.terms_url, date '2026-12-22', v.notes
from (values
  ('recruitee', 'Careers Site API: GET https://{company}.recruitee.com/api/offers/', 'No key today; Recruitee plans to require a per-company token from 10 February 2027.',
   null, null, 'Link to the employer''s Recruitee posting.', 'Not published.', 'Not specified.', 'Per employer.', 'Employer careers page',
   'https://docs.recruitee.com/reference/offers', 'Public endpoint for showing an employer''s published jobs. Same basis as the other employer-board connectors (owner decision 2026-12-14).'),
  ('personio', 'XML feed: GET https://{company}.jobs.personio.de/xml?language=en', 'No credentials (the employer turns the feed on).',
   null, null, 'Link to the employer''s Personio posting.', 'Not published.', 'Not specified.', 'Per employer.', 'Employer careers page',
   'https://developer.personio.de/reference/get_xml', 'Public feed of an employer''s open positions. Same basis as the other employer-board connectors.'),
  ('breezy', 'Job board feed: GET https://{company}.breezy.hr/json', 'No key.',
   null, null, 'Link to the employer''s Breezy posting.', 'Not published.', 'Not specified.', 'Per employer.', 'Employer careers page',
   'https://breezy.hr', 'Public feed used by Breezy''s own job widget. Same basis as the other employer-board connectors.'),
  ('usajobs', 'Search API: GET https://data.usajobs.gov/api/search', 'Free API key, sent with the registered email as User-Agent.',
   true, true, 'Show USAJOBS data unaltered; link to the announcement on USAJOBS.', 'Not published; be reasonable.', 'Keep data current; remove closed announcements.',
   'United States federal government jobs.', 'USAJOBS announcement', 'https://developer.usajobs.gov/APIRequest/', 'Official government API built for third-party job sites. Values may be normalised but not altered.')
) as v(key, access_method, requirements, commercial, redistribution, attribution, rate_limits, retention, coverage, destination, terms_url, notes)
join public.opportunity_sources s on s.key = v.key
on conflict (source_id) do nothing;

-- Their feeds only list open jobs, so being in today's feed is the proof.
update public.opportunity_sources set lists_only_open = true where key in ('recruitee', 'personio', 'breezy', 'usajobs');

-- Find these companies' boards in links too.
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
    union all
    select 'recruitee', lower(m[1]) from src, regexp_matches(t, '//([A-Za-z0-9-]{2,60})\.recruitee\.com', 'g') m
    union all
    select 'personio', lower(m[1]) from src, regexp_matches(t, '//([A-Za-z0-9-]{2,60})\.jobs\.personio\.(?:de|com)', 'g') m
    union all
    select 'breezy', lower(m[1]) from src, regexp_matches(t, '//([A-Za-z0-9-]{2,60})\.breezy\.hr', 'g') m
  )
  select ats, board, count(*)::integer as seen
  from found
  where board !~* '^(embed|api|jobs|j|careers|v1|widget|apply|static|assets|oauth|login|search|en|en-us|en-gb|www|app|help|support|blog|status|marketplace)$'
  group by ats, board
  order by count(*) desc;
$$;
revoke execute on function public.discover_ats_boards(timestamptz) from public, anon, authenticated;
grant execute on function public.discover_ats_boards(timestamptz) to service_role;
