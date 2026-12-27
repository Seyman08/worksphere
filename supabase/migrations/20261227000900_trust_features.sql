-- Trust features that set Worksphere apart:
--   1. Employer reply score   (from tracker + inbox data, totals only)
--   2. Real salaries          (anonymous, shown once 3+ people shared)
--   3. Referral finder        (opt-in referrers, contact shared only on accept)
--   4. Real interview questions (shared by members, no names attached)
-- Nothing here exposes who someone is. Totals only appear once enough people
-- contributed, so no one can be picked out.

-- A job title without seniority or detail, so "Senior Product Manager, B2C"
-- and "Product Manager" count as the same role.
create or replace function public.role_key(p_title text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(
    lower(split_part(split_part(split_part(coalesce(p_title, ''), ',', 1), '(', 1), ' - ', 1)),
    '\m(senior|sr|junior|jr|lead|principal|staff|mid|level|i|ii|iii|iv)\M\.?', '', 'g'),
    '[^a-z0-9]+', ' ', 'g'));
$$;

-- The same company under a longer or shorter name ("Kuda" and "Kuda
-- Technologies"), whole words only, so "Kuda" never matches "Kudabank".
create or replace function public.same_company(a text, b text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(a, '') <> '' and coalesce(b, '') <> '' and (a = b or a like b || ' %' or b like a || ' %');
$$;

-- ---------------------------------------------------------------------------
-- 1. Employer reply score
-- ---------------------------------------------------------------------------
-- Of the members who applied to a company in the last year, how many heard
-- back (moved on, were rejected, or got an employer email), and how fast.
-- Fresh applications (under 3 weeks, no reply yet) aren't counted against
-- the employer. Only shown once 5+ different members applied.
create or replace function public.employer_reply_stats(p_keys text[])
returns table (company_key text, applicants integer, replied integer, median_days numeric)
language sql stable security definer set search_path = '' as $$
  with apps as (
    select a.user_id, req.k, a.applied_at,
      least(
        (select min(ev.occurred_at) from public.application_events ev
          where ev.application_id = a.id and ev.to_status in ('assessment', 'interview', 'offer', 'rejected')
            and ev.occurred_at >= a.applied_at - interval '1 day'),
        (select min(cr.occurred_at) from public.communication_records cr
          where cr.application_id = a.id and cr.direction = 'inbound'
            and cr.classification in ('interview_invite', 'rejection', 'assessment', 'offer'))
      ) as reply_at
    from public.applications a
    join unnest(p_keys) as req(k) on public.same_company(public.company_key(a.organisation_name), req.k)
    where a.kind = 'employment' and a.deleted_at is null and a.applied_at is not null
      and a.applied_at > now() - interval '365 days'
  ), counted as (
    -- One row per member and company: did they ever hear back, and how fast.
    select k, user_id, min(applied_at) as applied_at, min(reply_at) as reply_at
    from apps
    where reply_at is not null or applied_at < now() - interval '21 days'
    group by k, user_id
  )
  select k, count(*)::integer, count(reply_at)::integer,
    round((percentile_cont(0.5) within group (order by extract(epoch from (reply_at - applied_at)) / 86400)
      filter (where reply_at is not null))::numeric, 0)
  from counted
  where k <> ''
  group by k
  having count(*) >= 5;
$$;
revoke execute on function public.employer_reply_stats(text[]) from public;
grant execute on function public.employer_reply_stats(text[]) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Real salaries
-- ---------------------------------------------------------------------------
create table public.salary_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  role_title text not null check (char_length(role_title) between 2 and 120),
  role_key text generated always as (public.role_key(role_title)) stored,
  organisation_name text check (char_length(organisation_name) <= 160),
  company_key text generated always as (nullif(public.company_key(organisation_name), '')) stored,
  city text check (char_length(city) <= 80),
  country char(2) not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  monthly_amount numeric(14, 2) not null check (monthly_amount > 0 and monthly_amount < 1e12),
  years_experience integer check (years_experience between 0 and 60),
  employment_type text check (employment_type in ('full_time', 'part_time', 'contract', 'internship', 'freelance')),
  created_at timestamptz not null default now()
);
create index salary_reports_role_idx on public.salary_reports (role_key, country, currency);
alter table public.salary_reports enable row level security;
create policy salary_reports_own_select on public.salary_reports for select to authenticated using (user_id = (select auth.uid()));
create policy salary_reports_own_insert on public.salary_reports for insert to authenticated with check (user_id = (select auth.uid()));
create policy salary_reports_own_delete on public.salary_reports for delete to authenticated using (user_id = (select auth.uid()));
revoke update on public.salary_reports from authenticated, anon;
grant select, insert, delete on public.salary_reports to authenticated;

-- Pay for a role in a country (and city, if 3+ shared there), from the last
-- two years, per currency. Only once 3+ different members shared.
create or replace function public.salary_insights(p_title text, p_country text, p_city text default null)
returns table (scope text, currency text, people integer, low numeric, median numeric, high numeric)
language sql stable security definer set search_path = '' as $$
  with base as (
    select s.user_id, s.currency, s.monthly_amount, s.city
    from public.salary_reports s
    where s.role_key = public.role_key(p_title) and s.role_key <> ''
      and s.country = upper(p_country) and s.created_at > now() - interval '2 years'
  ), scoped as (
    select 'city'::text as scope, b.* from base b where p_city is not null and lower(b.city) = lower(p_city)
    union all
    select 'country', b.* from base b
  ), latest as (
    -- One figure per member: their newest.
    select distinct on (scope, user_id, currency) scope, user_id, currency, monthly_amount from scoped
  )
  select scope, currency, count(*)::integer,
    round(percentile_cont(0.25) within group (order by monthly_amount)::numeric, -2),
    round(percentile_cont(0.5) within group (order by monthly_amount)::numeric, -2),
    round(percentile_cont(0.75) within group (order by monthly_amount)::numeric, -2)
  from latest
  group by scope, currency
  having count(*) >= 3
  order by case scope when 'city' then 0 else 1 end, count(*) desc;
$$;
revoke execute on function public.salary_insights(text, text, text) from public;
grant execute on function public.salary_insights(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Referral finder
-- ---------------------------------------------------------------------------
create table public.referral_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organisation_name text not null check (char_length(organisation_name) between 2 and 160),
  company_key text generated always as (public.company_key(organisation_name)) stored,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, company_key)
);
create index referral_offers_company_idx on public.referral_offers (company_key);
alter table public.referral_offers enable row level security;
create policy referral_offers_own on public.referral_offers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.referral_offers to authenticated;

create table public.referral_requests (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.referral_offers (id) on delete cascade,
  referrer_id uuid not null references public.users (id) on delete cascade,
  requester_id uuid not null references public.users (id) on delete cascade,
  company_key text not null,
  organisation_name text not null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  job_title text check (char_length(job_title) <= 300),
  message text not null check (char_length(message) between 10 and 1200),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index referral_requests_referrer_idx on public.referral_requests (referrer_id, status, created_at desc);
create index referral_requests_requester_idx on public.referral_requests (requester_id, created_at desc);
create unique index referral_requests_one_pending on public.referral_requests (requester_id, company_key) where status = 'pending';
alter table public.referral_requests enable row level security;
create policy referral_requests_parties on public.referral_requests for select to authenticated
  using (requester_id = (select auth.uid()) or referrer_id = (select auth.uid()));
-- Requests are only created and answered through the functions below.
revoke insert, update, delete on public.referral_requests from authenticated, anon;
grant select on public.referral_requests to authenticated;



-- How many other members offer referrals at a company (no names).
create or replace function public.referral_offer_count(p_key text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.referral_offers o
  where public.same_company(o.company_key, p_key) and o.user_id is distinct from (select auth.uid());
$$;
revoke execute on function public.referral_offer_count(text) from public;
grant execute on function public.referral_offer_count(text) to authenticated, service_role;

-- Sends a referral request to up to 2 members who offered at that company,
-- the ones asked least recently first. Limits: one pending request per
-- company, 5 requests a day.
create or replace function public.request_referral(p_organisation text, p_opportunity uuid, p_job_title text, p_message text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_key text := public.company_key(p_organisation);
  v_sent integer := 0;
  v_offer record;
  v_name text;
begin
  if v_me is null then raise exception 'not signed in'; end if;
  if coalesce(v_key, '') = '' then raise exception 'no company'; end if;
  if char_length(coalesce(p_message, '')) < 10 then raise exception 'message too short'; end if;
  if exists (select 1 from public.referral_requests r where r.requester_id = v_me and r.company_key = v_key and r.status = 'pending') then
    raise exception 'already asked';
  end if;
  if (select count(distinct r.company_key) from public.referral_requests r where r.requester_id = v_me and r.created_at > now() - interval '1 day') >= 5 then
    raise exception 'daily limit';
  end if;
  select coalesce(nullif(btrim(u.full_name), ''), 'A Worksphere member') into v_name from public.users u where u.id = v_me;
  for v_offer in
    select o.* from public.referral_offers o
    where public.same_company(o.company_key, v_key) and o.user_id <> v_me
    order by (select max(r.created_at) from public.referral_requests r where r.referrer_id = o.user_id) nulls first
    limit 2
  loop
    insert into public.referral_requests (offer_id, referrer_id, requester_id, company_key, organisation_name, opportunity_id, job_title, message)
    values (v_offer.id, v_offer.user_id, v_me, v_key, v_offer.organisation_name, p_opportunity, left(p_job_title, 300), left(p_message, 1200));
    insert into public.notifications (user_id, type, title, body, link_path)
    values (v_offer.user_id, 'referral_request', v_name || ' asked you for a referral at ' || v_offer.organisation_name,
      left(coalesce(p_job_title, ''), 200), '/referrals');
    v_sent := v_sent + 1;
  end loop;
  if v_sent = 0 then raise exception 'no referrers'; end if;
  return v_sent;
end;
$$;
revoke execute on function public.request_referral(text, uuid, text, text) from public;
grant execute on function public.request_referral(text, uuid, text, text) to authenticated;

-- The referrer accepts (sharing their name and email with the requester) or declines.
create or replace function public.answer_referral(p_request uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_req record;
  v_name text;
  v_email text;
begin
  select * into v_req from public.referral_requests r where r.id = p_request and r.referrer_id = v_me and r.status = 'pending';
  if not found then raise exception 'not found'; end if;
  update public.referral_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_request;
  select coalesce(nullif(btrim(u.full_name), ''), 'A Worksphere member'), u.email into v_name, v_email from public.users u where u.id = v_me;
  insert into public.notifications (user_id, type, title, body, link_path)
  values (v_req.requester_id, 'referral_answer',
    case when p_accept then v_name || ' will refer you at ' || v_req.organisation_name
         else 'A member at ' || v_req.organisation_name || ' can''t refer you this time' end,
    case when p_accept then 'Contact them at ' || v_email || ' to share your CV.' else 'You can ask other members, or apply directly.' end,
    '/referrals');
end;
$$;
revoke execute on function public.answer_referral(uuid, boolean) from public;
grant execute on function public.answer_referral(uuid, boolean) to authenticated;

-- What each side of a request may see: the requester sees the referrer's
-- name and email only once they accepted; the referrer sees who asked.
create or replace function public.my_referral_requests()
returns table (id uuid, side text, organisation_name text, job_title text, opportunity_id uuid, message text, status text,
  created_at timestamptz, other_name text, other_headline text, other_email text)
language sql stable security definer set search_path = '' as $$
  select r.id, 'incoming', r.organisation_name, r.job_title, r.opportunity_id, r.message, r.status, r.created_at,
    coalesce(nullif(btrim(u.full_name), ''), 'A Worksphere member'), p.headline,
    case when r.status = 'accepted' then u.email end
  from public.referral_requests r
  join public.users u on u.id = r.requester_id
  left join public.candidate_profiles p on p.user_id = r.requester_id
  where r.referrer_id = (select auth.uid())
  union all
  select r.id, 'outgoing', r.organisation_name, r.job_title, r.opportunity_id, r.message, r.status, r.created_at,
    case when r.status = 'accepted' then coalesce(nullif(btrim(u.full_name), ''), 'A Worksphere member') else null end, null,
    case when r.status = 'accepted' then u.email end
  from public.referral_requests r
  join public.users u on u.id = r.referrer_id
  where r.requester_id = (select auth.uid())
  order by created_at desc
  limit 200;
$$;
revoke execute on function public.my_referral_requests() from public;
grant execute on function public.my_referral_requests() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Real interview questions
-- ---------------------------------------------------------------------------
create table public.interview_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  application_id uuid references public.applications (id) on delete set null,
  organisation_name text not null check (char_length(organisation_name) between 2 and 160),
  company_key text generated always as (public.company_key(organisation_name)) stored,
  role_title text not null check (char_length(role_title) between 2 and 160),
  stage text check (stage in ('phone_screen', 'first_interview', 'technical', 'final', 'assessment', 'other')),
  questions text[] not null check (cardinality(questions) between 1 and 12),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index interview_reports_company_idx on public.interview_reports (company_key, created_at desc) where not hidden;
alter table public.interview_reports enable row level security;
-- Members add, see and delete their own; only admins can change one (to hide it).
create policy interview_reports_own_select on public.interview_reports for select to authenticated using (user_id = (select auth.uid()));
create policy interview_reports_own_insert on public.interview_reports for insert to authenticated with check (user_id = (select auth.uid()) and not hidden);
create policy interview_reports_own_delete on public.interview_reports for delete to authenticated using (user_id = (select auth.uid()));
revoke update on public.interview_reports from authenticated, anon;
grant select, insert, delete on public.interview_reports to authenticated;

-- Questions members were asked at a company, newest first, with no names.
create or replace function public.company_interview_questions(p_key text, p_limit integer default 30)
returns table (role_title text, stage text, question text, asked_month text)
language sql stable security definer set search_path = '' as $$
  select r.role_title, r.stage, q.question, to_char(r.created_at, 'Mon YYYY')
  from public.interview_reports r
  cross join lateral unnest(r.questions) as q(question)
  where public.same_company(r.company_key, p_key) and not r.hidden and btrim(q.question) <> ''
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;
revoke execute on function public.company_interview_questions(text, integer) from public;
grant execute on function public.company_interview_questions(text, integer) to authenticated, service_role;
