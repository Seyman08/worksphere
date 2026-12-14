-- 0012 More sources: Remotive, Arbeitnow (EU + UK), Reed, Adzuna, Jooble.
-- Reed, Adzuna and Jooble need free API keys in the environment; until then
-- the ingester skips them and says which key is missing.

insert into public.opportunity_sources (key, name, kind, homepage_url, status, poll_interval_minutes, config) values
  ('remotive', 'Remotive', 'public_api', 'https://remotive.com', 'active', 360, '{}'),
  ('arbeitnow', 'Arbeitnow', 'public_api', 'https://www.arbeitnow.com', 'active', 240, '{}'),
  ('arbeitnow_uk', 'Arbeitnow UK', 'public_api', 'https://www.arbeitnow.co.uk', 'active', 240, '{}'),
  ('reed', 'Reed', 'commercial_api', 'https://www.reed.co.uk', 'active', 360, '{}'),
  ('adzuna', 'Adzuna', 'commercial_api', 'https://www.adzuna.co.uk', 'active', 720, '{"locations": ["gb", "us", "ca", "au", "za", "in"]}'),
  ('jooble', 'Jooble', 'commercial_api', 'https://jooble.org', 'active', 720, '{"locations": ["United Kingdom", "Nigeria", "Remote"]}')
on conflict (key) do update set name = excluded.name, kind = excluded.kind, homepage_url = excluded.homepage_url;

insert into public.source_permissions (
  source_id, access_method, requirements, commercial_use_permitted, redistribution_permitted,
  attribution_requirements, rate_limits, data_retention, geographic_coverage, application_destination,
  terms_url, last_reviewed_at, notes
)
select s.id, v.access_method, v.requirements, v.commercial, v.redistribution, v.attribution, v.rate_limits,
       v.retention, v.coverage, v.destination, v.terms_url, date '2026-12-14', v.notes
from (values
  ('remotive', 'Public JSON API: GET https://remotive.com/api/remote-jobs', 'No key.', true, true,
   'Link back to the job''s URL on Remotive and name Remotive as the source.',
   'At most 4 fetches a day; more than 2 requests a minute is blocked.', 'Not specified.',
   'Worldwide remote roles; listings delayed 24 hours.', 'Remotive job page', 'https://github.com/remotive-com/remote-jobs-api',
   'Using listings to gate sign-ups or collect email addresses breaches their terms. Access can be revoked without attribution.'),
  ('arbeitnow', 'Public JSON API: GET https://www.arbeitnow.com/api/job-board-api (paginated)', 'No key.', true, true,
   'Link back to Arbeitnow; do not abuse the API.', 'Not published; be gentle.', 'Not specified.',
   'Europe (mainly Germany/DACH) and remote.', 'Arbeitnow job page', 'https://www.arbeitnow.com/blog/job-board-api',
   'Free public job board API offered for aggregators and side projects.'),
  ('arbeitnow_uk', 'Public JSON API: GET https://www.arbeitnow.co.uk/api/job-board-api', 'No key.', true, true,
   'Link back to Arbeitnow; do not abuse the API.', 'Not published; be gentle.', 'Not specified.',
   'United Kingdom.', 'Arbeitnow UK job page', 'https://www.arbeitnow.com/blog/job-board-api', 'UK edition launched 2026.'),
  ('reed', 'Jobseeker API: GET https://www.reed.co.uk/api/1.0/search (HTTP Basic auth, key as username)',
   'Free API key from reed.co.uk/developers/jobseeker (REED_API_KEY).', null, null,
   'Link to the job on reed.co.uk.', 'Not published for the Jobseeker API.', 'Not specified.',
   'United Kingdom.', 'reed.co.uk job page', 'https://www.reed.co.uk/developers/jobseeker',
   'Search API: queried with the terms in config.queries. Search results contain a description snippet only.'),
  ('adzuna', 'Search API: GET https://api.adzuna.com/v1/api/jobs/{country}/search/{page}',
   'Free app_id and app_key from developer.adzuna.com (ADZUNA_APP_ID, ADZUNA_APP_KEY).', null, null,
   'Link to the Adzuna listing (redirect_url).', 'Per app_id; free and commercial tiers.', 'Not specified.',
   'UK, US, Canada, Australia, South Africa, India and other supported countries (not Nigeria).', 'Adzuna redirect URL',
   'https://developer.adzuna.com/docs/terms_of_service',
   'Commercial use is allowed for a 14-day trial; ongoing commercial use needs a licence agreed with Adzuna. Predicted salaries are ignored.'),
  ('jooble', 'REST API: POST https://jooble.org/api/{key} with {keywords, location, page}',
   'Free key requested via jooble.org/api/about (JOOBLE_API_KEY).', true, true,
   'Link to the Jooble listing.', 'Not published.', 'Not specified.',
   'Worldwide (60+ countries), including Nigeria and the UK.', 'Jooble listing link', 'https://jooble.org/api/about',
   'Offered so webmasters can show Jooble search results on their own sites. Descriptions are snippets only.')
) as v(key, access_method, requirements, commercial, redistribution, attribution, rate_limits, retention, coverage, destination, terms_url, notes)
join public.opportunity_sources s on s.key = v.key
on conflict (source_id) do update set
  access_method = excluded.access_method, requirements = excluded.requirements,
  commercial_use_permitted = excluded.commercial_use_permitted, redistribution_permitted = excluded.redistribution_permitted,
  attribution_requirements = excluded.attribution_requirements, rate_limits = excluded.rate_limits,
  data_retention = excluded.data_retention, geographic_coverage = excluded.geographic_coverage,
  application_destination = excluded.application_destination, terms_url = excluded.terms_url,
  last_reviewed_at = excluded.last_reviewed_at, notes = excluded.notes;
