-- Development seed (runs on `supabase db reset` locally only; never in production).
-- Registers the opportunity sources the discovery engine will support.
-- No listings are inserted: real data arrives through connectors in Milestone 3.

insert into public.opportunity_sources (key, name, kind, homepage_url, status) values
  ('remoteok', 'Remote OK', 'public_api', 'https://remoteok.com', 'awaiting_authorisation'),
  ('jobicy', 'Jobicy', 'public_api', 'https://jobicy.com', 'awaiting_authorisation'),
  ('greenhouse', 'Greenhouse job boards', 'ats_board', 'https://www.greenhouse.com', 'awaiting_authorisation'),
  ('lever', 'Lever job boards', 'ats_board', 'https://www.lever.co', 'awaiting_authorisation'),
  ('ashby', 'Ashby job boards', 'ats_board', 'https://www.ashbyhq.com', 'awaiting_authorisation'),
  ('smartrecruiters', 'SmartRecruiters', 'ats_board', 'https://www.smartrecruiters.com', 'awaiting_authorisation'),
  ('user_submitted', 'Added by you', 'user_submitted', null, 'active')
on conflict (key) do nothing;
