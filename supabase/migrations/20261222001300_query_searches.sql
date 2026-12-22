-- 0032 When someone searches Discover and few proven-open jobs come up,
-- Worksphere asks the job sites for that search right away. This remembers
-- when each search was last sent, so the same one isn't repeated within 6 hours.
create table public.query_searches (
  query text primary key check (char_length(query) between 2 and 120),
  searched_at timestamptz not null default now(),
  found integer
);
alter table public.query_searches enable row level security;
revoke all on public.query_searches from anon, authenticated;
-- Server only (no policies).
