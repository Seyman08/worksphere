-- 0029 Telegram alerts, invites, follow-up nudges and following companies.

-- ---------------------------------------------------------------------------
-- Telegram: a person links their Telegram chat by opening a one-time link.
-- ---------------------------------------------------------------------------
create table public.telegram_links (
  user_id uuid primary key references public.users (id) on delete cascade,
  chat_id bigint not null unique,
  username text,
  enabled boolean not null default true,
  linked_at timestamptz not null default now()
);
create table public.telegram_link_tokens (
  token text primary key check (char_length(token) between 16 and 64),
  user_id uuid not null references public.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '30 minutes'
);
alter table public.telegram_links enable row level security;
alter table public.telegram_link_tokens enable row level security;
revoke all on public.telegram_links, public.telegram_link_tokens from anon, authenticated;
grant select, delete on public.telegram_links to authenticated;
grant update (enabled) on public.telegram_links to authenticated;
create policy telegram_links_own on public.telegram_links for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Tokens are only made and used by the server.

-- ---------------------------------------------------------------------------
-- Invites: everyone gets a code; new people can say who invited them.
-- ---------------------------------------------------------------------------
create table public.referrals (
  user_id uuid primary key references public.users (id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]{6,16}$'),
  referred_by uuid references public.users (id) on delete set null,
  referred_at timestamptz,
  created_at timestamptz not null default now()
);
create index referrals_referred_by on public.referrals (referred_by);
alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;
grant select on public.referrals to authenticated;
create policy referrals_own on public.referrals for select to authenticated using (user_id = auth.uid());

-- Your code (made the first time you ask).
create or replace function public.my_referral_code() returns text
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select code into v from public.referrals where user_id = auth.uid();
  if v is not null then return v; end if;
  loop
    v := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    exit when v ~ '^[a-z0-9]{8}$' and not exists (select 1 from public.referrals where code = v);
  end loop;
  insert into public.referrals (user_id, code) values (auth.uid(), v)
  on conflict (user_id) do update set code = public.referrals.code returning code into v;
  return v;
end;
$$;

-- Records who invited you. Only once, only within 30 days of joining, never yourself.
create or replace function public.claim_referral(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_by uuid; v_joined timestamptz;
begin
  if auth.uid() is null then return false; end if;
  select user_id into v_by from public.referrals where code = lower(trim(p_code));
  if v_by is null or v_by = auth.uid() then return false; end if;
  select created_at into v_joined from public.users where id = auth.uid();
  if v_joined < now() - interval '30 days' then return false; end if;
  perform public.my_referral_code();
  update public.referrals set referred_by = v_by, referred_at = now() where user_id = auth.uid() and referred_by is null;
  return found;
end;
$$;

-- How many people you've invited, and the extra AI uses that earns (10 each, up to 200).
create or replace function public.my_referral_stats() returns table (invited integer, bonus_ai integer)
language sql stable security definer set search_path = '' as $$
  select count(*)::integer, least(count(*)::integer * 10, 200)
  from public.referrals where referred_by = auth.uid();
$$;
revoke execute on function public.my_referral_code(), public.claim_referral(text), public.my_referral_stats() from public, anon;
grant execute on function public.my_referral_code(), public.claim_referral(text), public.my_referral_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Follow-up nudges: when we last nudged about an application.
-- ---------------------------------------------------------------------------
alter table public.applications add column if not exists followup_nudged_at timestamptz;

-- ---------------------------------------------------------------------------
-- Following companies (by name, as listings name them).
-- ---------------------------------------------------------------------------
create table public.company_follows (
  user_id uuid not null references public.users (id) on delete cascade,
  company_key text not null check (char_length(company_key) between 1 and 200),
  company_name text not null check (char_length(company_name) between 1 and 200),
  last_notified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, company_key)
);
alter table public.company_follows enable row level security;
revoke all on public.company_follows from anon, authenticated;
grant select, insert, delete on public.company_follows to authenticated;
create policy company_follows_own on public.company_follows for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The same key for "Acme Ltd", "ACME" and "Acme Limited".
create or replace function public.company_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select trim(regexp_replace(
    regexp_replace(lower(coalesce(p_name, '')), '\m(ltd|limited|inc|llc|plc|gmbh|co|corp|corporation|company|group|uk|the)\M\.?', '', 'g'),
    '[^a-z0-9]+', ' ', 'g'));
$$;
create index if not exists opportunities_company_key on public.opportunities (public.company_key(organisation_name)) where status = 'active';

-- Open jobs at a company (public listings only), newest first.
create or replace function public.company_jobs(p_key text, p_limit integer default 50)
returns table (id uuid, title text, organisation_name text, location_text text, arrangement text, category text, published_at timestamptz, discovered_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.title, o.organisation_name, o.location_text, o.arrangement::text, o.category::text, o.published_at, o.discovered_at
  from public.opportunities o
  where o.status = 'active' and o.submitted_by is null and o.open_proof_until > now()
    and public.company_key(o.organisation_name) = p_key and p_key <> ''
  order by coalesce(o.published_at, o.discovered_at) desc
  limit least(greatest(p_limit, 1), 200);
$$;
revoke execute on function public.company_jobs(text, integer) from public;
grant execute on function public.company_jobs(text, integer) to anon, authenticated, service_role;
