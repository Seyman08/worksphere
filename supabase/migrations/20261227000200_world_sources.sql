-- 0038 More countries from official and open sources:
--   jobtech        Sweden's public employment service (open data, CC0, no key)
--   weworkremotely We Work Remotely public RSS feed (links back to WWR)
--   reliefweb      UN OCHA humanitarian and development jobs, every country (free appname)

insert into public.opportunity_sources (key, name, kind, homepage_url, status, poll_interval_minutes, config) values
  ('jobtech', 'Arbetsförmedlingen (Sweden)', 'public_api', 'https://jobtechdev.se', 'active', 720, '{"pages": 15}'),
  ('weworkremotely', 'We Work Remotely', 'public_api', 'https://weworkremotely.com', 'active', 720, '{}'),
  ('reliefweb', 'ReliefWeb (UN OCHA)', 'public_api', 'https://reliefweb.int/jobs', 'active', 720, '{"pages": 3}')
on conflict (key) do update set name = excluded.name, kind = excluded.kind, homepage_url = excluded.homepage_url;

insert into public.source_permissions (
  source_id, access_method, requirements, commercial_use_permitted, redistribution_permitted,
  attribution_requirements, rate_limits, data_retention, geographic_coverage, application_destination,
  terms_url, last_reviewed_at, notes
)
select s.id, v.access_method, v.requirements, v.commercial, v.redistribution, v.attribution, v.rate_limits,
       v.retention, v.coverage, v.destination, v.terms_url, date '2026-12-27', v.notes
from (values
  ('jobtech', 'JobSearch API: GET https://jobsearch.api.jobtechdev.se/search', 'No key.',
   true, true, 'None required (CC0); we link to the Platsbanken ad.', 'Not published; be reasonable.', 'Keep current.',
   'Sweden.', 'Platsbanken ad or employer apply link', 'https://jobtechdev.se/en/components/jobsearch', 'Official open data from the Swedish Public Employment Service, published under CC0.'),
  ('weworkremotely', 'Public RSS: GET https://weworkremotely.com/remote-jobs.rss', 'No key.',
   true, null, 'Link every job back to We Work Remotely; applications go through WWR.', 'Not published.', 'Keep current; feed lists only open jobs.',
   'Remote, worldwide.', 'We Work Remotely job page', 'https://weworkremotely.com/remote-job-rss-feed', 'WWR says anyone can use the feed if links go back to WWR. Their API terms ask apps not to compete with or replace WWR; we send every applicant to WWR.'),
  ('reliefweb', 'API: POST https://api.reliefweb.int/v2/jobs?appname=…', 'Free, pre-approved appname (RELIEFWEB_APPNAME).',
   true, null, 'Link to the ReliefWeb job page; content may belong to the posting organisation.', 'Not published; be reasonable.', 'Keep current; only published jobs before their closing date.',
   'Humanitarian and development jobs in every country, including all of Africa.', 'ReliefWeb job page', 'https://apidoc.reliefweb.int', 'Run by UN OCHA. Anyone may use the API with an approved appname.')
) as v(key, access_method, requirements, commercial, redistribution, attribution, rate_limits, retention, coverage, destination, terms_url, notes)
join public.opportunity_sources s on s.key = v.key
on conflict (source_id) do nothing;

-- Each lists only open jobs, so being in today's results is the proof.
update public.opportunity_sources set lists_only_open = true where key in ('jobtech', 'weworkremotely', 'reliefweb');
