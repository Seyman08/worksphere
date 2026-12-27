-- 1. Limits against abuse: a small counter per key ("this person, AI tools"),
--    reset after its time window. Only the server can use it.
create table public.rate_limits (
  key text primary key check (char_length(key) <= 200),
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- Counts one hit; true while still within the limit.
create or replace function public.take_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (left(p_key, 200), now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  -- Now and then, clear counters nobody has touched for a day.
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end;
$$;
revoke execute on function public.take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_rate_limit(text, integer, integer) to service_role;

-- 2. Pay shown with the wrong period. Some sources label every salary "a
--    year", so hourly rates showed as "US$70–120 a year". In strong
--    currencies nobody earns under 1,500 a year for a job.
update public.employment_details
set salary_period = case when coalesce(salary_max, salary_min) <= 500 then 'hour'::public.pay_period else 'day'::public.pay_period end
where salary_period = 'year'
  and upper(salary_currency) in ('USD', 'GBP', 'EUR', 'CAD', 'AUD', 'CHF', 'NZD', 'SGD', 'SEK', 'NOK', 'DKK')
  and coalesce(salary_max, salary_min) > 0
  and coalesce(salary_max, salary_min) <= 1500;

update public.contract_details
set rate_period = case when coalesce(rate_max, rate_min) <= 500 then 'hour'::public.pay_period else 'day'::public.pay_period end
where rate_period = 'year'
  and upper(rate_currency) in ('USD', 'GBP', 'EUR', 'CAD', 'AUD', 'CHF', 'NZD', 'SGD', 'SEK', 'NOK', 'DKK')
  and coalesce(rate_max, rate_min) > 0
  and coalesce(rate_max, rate_min) <= 1500;

-- 3. Morning Telegram message: "Your Apply Pack is ready". On by default for
--    anyone with Telegram (Pro and Premium); they can switch it off.
alter table public.telegram_links
  add column if not exists morning_pack boolean not null default true,
  add column if not exists last_pack_ids uuid[] not null default '{}',
  add column if not exists last_pack_at timestamptz;
