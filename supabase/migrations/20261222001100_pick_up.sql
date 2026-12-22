-- 0030 Pick up where you left off: unfinished forms, saved as you type, and jobs
-- you went off to apply for on another site.
-- ---------------------------------------------------------------------------
create table public.drafts (
  user_id uuid not null references public.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 120),
  path text not null check (path ~ '^/[A-Za-z0-9/_?=&%.-]*$' and char_length(path) <= 300),
  title text not null check (char_length(title) between 1 and 200),
  data jsonb not null check (pg_column_size(data) <= 200000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index drafts_recent on public.drafts (user_id, updated_at desc);
alter table public.drafts enable row level security;
revoke all on public.drafts from anon, authenticated;
grant select, insert, update, delete on public.drafts to authenticated;
create policy drafts_own on public.drafts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.outbound_applies (
  user_id uuid not null references public.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  clicked_at timestamptz not null default now(),
  -- null: not answered yet; 'later': ask again tomorrow; 'applied' / 'no': answered.
  answer text check (answer in ('later', 'applied', 'no')),
  answered_at timestamptz,
  primary key (user_id, opportunity_id)
);
create index outbound_applies_open on public.outbound_applies (user_id, clicked_at desc);
alter table public.outbound_applies enable row level security;
revoke all on public.outbound_applies from anon, authenticated;
grant select, insert, update, delete on public.outbound_applies to authenticated;
create policy outbound_applies_own on public.outbound_applies for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
