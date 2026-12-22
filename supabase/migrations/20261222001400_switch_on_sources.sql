-- 0033 Switch on every built-in source still waiting for review (owner
-- decision, 2026-12-22). Sources an admin switched off on purpose ("disabled")
-- are left alone.
update public.opportunity_sources
set status = 'active'
where status = 'awaiting_authorisation'
  and key in ('remoteok', 'jobicy', 'remotive', 'arbeitnow', 'arbeitnow_uk', 'reed', 'adzuna', 'jooble',
              'greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'himalayas', 'worksphere');
