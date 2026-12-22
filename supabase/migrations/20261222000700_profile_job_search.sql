-- 0026 When we last searched the job APIs for someone's own roles, so Home
-- can start a fresh search for them at most every few hours.
alter table public.candidate_profiles add column if not exists last_job_search_at timestamptz;
