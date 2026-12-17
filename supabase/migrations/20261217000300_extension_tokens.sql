-- 0018 Connection codes for the browser extension.
-- Only a SHA-256 hash of each code is stored; the code itself is shown once.

create table public.extension_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix text not null check (char_length(token_prefix) <= 12),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index extension_tokens_user on public.extension_tokens (user_id, created_at desc);

alter table public.extension_tokens enable row level security;
create policy extension_tokens_select on public.extension_tokens for select to authenticated using (user_id = (select auth.uid()));
create policy extension_tokens_insert on public.extension_tokens for insert to authenticated with check (user_id = (select auth.uid()) and revoked_at is null);
-- Users may only revoke (not edit) their codes.
create policy extension_tokens_update on public.extension_tokens for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy extension_tokens_delete on public.extension_tokens for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.extension_tokens from anon, authenticated;
grant select, delete on public.extension_tokens to authenticated;
grant insert (user_id, name, token_hash, token_prefix) on public.extension_tokens to authenticated;
grant update (revoked_at) on public.extension_tokens to authenticated;
