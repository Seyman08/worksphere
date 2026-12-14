-- 0013 Documents and AI: extracted text on document versions, storage
-- usage, and monthly AI usage for plan limits.

-- Text extracted at upload time (versions are append-only, so it is set on insert).
alter table public.document_versions add column if not exists extracted_text text;
alter table public.document_versions add column if not exists extraction_status text not null default 'none'
  check (extraction_status in ('none', 'ok', 'empty', 'failed', 'unsupported'));

alter table public.ai_generations add column if not exists document_version_id uuid references public.document_versions (id) on delete set null;
alter table public.ai_generations add column if not exists profile_variant_id uuid references public.profile_variants (id) on delete set null;
alter table public.ai_generations add column if not exists warnings jsonb not null default '[]'::jsonb;
create index if not exists ai_generations_month_idx on public.ai_generations (user_id, created_at) where status <> 'failed';
create index if not exists document_versions_document_idx on public.document_versions (document_id, version_number desc);

-- Bytes stored by the calling user (for the plan's storage limit).
create or replace function public.my_storage_bytes()
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(size_bytes), 0)::bigint from public.document_versions where user_id = auth.uid();
$$;

-- AI generations by the calling user this calendar month (UTC).
create or replace function public.my_ai_usage_this_month()
returns integer language sql stable security invoker set search_path = '' as $$
  select count(*)::int from public.ai_generations
  where user_id = auth.uid() and status <> 'failed' and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
$$;

grant execute on function public.my_storage_bytes() to authenticated;
grant execute on function public.my_ai_usage_this_month() to authenticated;

-- The server creates generations on the user's behalf (RLS still applies).
create policy ai_insert on public.ai_generations for insert to authenticated
  with check (user_id = (select auth.uid()) and status in ('pending', 'draft', 'failed'));
grant insert on public.ai_generations to authenticated;
revoke update on public.ai_generations from authenticated;
grant update (status, approved_at, output, output_structured) on public.ai_generations to authenticated;

-- Usage counts towards the monthly plan limit, so users can't remove rows or
-- mark them as failed to reset it. Drafts are discarded instead of deleted
-- (rows still go when the account is deleted, via the cascade).
drop policy if exists ai_delete on public.ai_generations;
revoke delete on public.ai_generations from authenticated;
drop policy if exists ai_update on public.ai_generations;
create policy ai_update on public.ai_generations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and status in ('draft', 'approved', 'discarded'));
