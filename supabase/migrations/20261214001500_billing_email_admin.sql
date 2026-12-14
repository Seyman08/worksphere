-- 0015 Billing webhooks, inbound email, admin.

-- Stripe webhook events already handled (Stripe may deliver an event twice).
create table public.billing_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Email: private forwarding addresses and the review queue.
-- ---------------------------------------------------------------------------
create table public.inbound_addresses (
  user_id uuid primary key references public.users (id) on delete cascade,
  token text not null unique check (token ~ '^[a-z0-9]{12,40}$'),
  created_at timestamptz not null default now()
);
alter table public.inbound_addresses enable row level security;
create policy inbound_select on public.inbound_addresses for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.inbound_addresses from anon, authenticated;
grant select on public.inbound_addresses to authenticated;

create or replace function public.new_inbound_token()
returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 16);
$$;

-- Returns the caller's forwarding token, creating one on first use; p_rotate issues a new one.
create or replace function public.my_inbound_token(p_rotate boolean default false)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare t text;
begin
  if auth.uid() is null then return null; end if;
  if p_rotate then delete from public.inbound_addresses where user_id = auth.uid(); end if;
  select token into t from public.inbound_addresses where user_id = auth.uid();
  if t is null then
    insert into public.inbound_addresses (user_id, token) values (auth.uid(), public.new_inbound_token())
    on conflict (user_id) do nothing;
    select token into t from public.inbound_addresses where user_id = auth.uid();
  end if;
  return t;
end;
$$;
revoke all on function public.my_inbound_token(boolean) from public, anon;
grant execute on function public.my_inbound_token(boolean) to authenticated;
revoke all on function public.new_inbound_token() from public, anon, authenticated;

alter table public.communication_records drop constraint if exists communication_records_origin_check;
alter table public.communication_records add constraint communication_records_origin_check
  check (origin in ('manual', 'gmail', 'outlook', 'platform', 'forwarded'));
-- confirmed: linked (by the user, or because the sender is the saved contact);
-- suggested: we think it's about suggested_application_id; unmatched; dismissed.
alter table public.communication_records add column if not exists review_status text not null default 'confirmed'
  check (review_status in ('confirmed', 'suggested', 'unmatched', 'dismissed'));
alter table public.communication_records add column if not exists suggested_application_id uuid references public.applications (id) on delete set null;
alter table public.communication_records add column if not exists match_reason text;
alter table public.communication_records add column if not exists classification_reason text;
create index if not exists communication_records_review_idx on public.communication_records (user_id, review_status, occurred_at desc);
create unique index if not exists communication_records_forwarded on public.communication_records (user_id, external_message_id)
  where origin = 'forwarded' and external_message_id is not null;

-- A message can only be linked to the user's own records.
create or replace function public.check_communication_links()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.application_id is not null and not exists (select 1 from public.applications where id = new.application_id and user_id = new.user_id) then
    raise exception 'application does not belong to this user' using errcode = '42501';
  end if;
  if new.suggested_application_id is not null and not exists (select 1 from public.applications where id = new.suggested_application_id and user_id = new.user_id) then
    new.suggested_application_id := null;
  end if;
  return new;
end;
$$;
create trigger communication_records_links before insert or update of application_id, suggested_application_id, user_id
  on public.communication_records for each row execute function public.check_communication_links();
