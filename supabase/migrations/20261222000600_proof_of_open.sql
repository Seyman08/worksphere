-- 0025 Proof that a job is open, or it isn't shown.
-- Discover and Home only show a listing when there's proof it's open now:
-- a company's own live jobs board listed it in the last 2 days, or its page
-- was checked and confirmed open in the last 3 days. Unchecked listings and
-- sites that block checks stay hidden until they're confirmed.

alter table public.opportunity_sources add column if not exists lists_only_open boolean not null default false;
-- These feeds are a company's own live board: a job is in them only while it's open.
update public.opportunity_sources set lists_only_open = true where key in ('greenhouse', 'lever', 'ashby', 'smartrecruiters');

create or replace function public.search_opportunities(
  p_query text default null,
  p_categories public.opportunity_category[] default null,
  p_arrangements public.work_arrangement[] default null,
  p_countries text[] default null,
  p_employment_types public.employment_type[] default null,
  p_seniority text[] default null,
  p_min_salary numeric default null,
  p_salary_currency text default null,
  p_min_budget numeric default null,
  p_posted_within_days integer default null,
  p_sponsorship_only boolean default false,
  p_has_deadline boolean default false,
  p_source_keys text[] default null,
  p_include_expired boolean default false,
  p_sort text default 'relevance',
  p_limit integer default 20,
  p_offset integer default 0
) returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_tsq tsquery := case when coalesce(btrim(p_query), '') = '' then null else websearch_to_tsquery('simple', p_query) end;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 300);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_where text;
  v_emp text := '';
  v_rank text;
  v_order text;
  v_ids uuid[];
  v_ranks real[];
  v_total bigint;
begin
  -- Only the filters that are switched on. Values are passed as $1..$12,
  -- never pasted into the text.
  v_where := case when p_include_expired then 'true' else 'o.status = ''active''' end;
  -- Only jobs with proof they're open right now:
  --   * posted on Worksphere, or added by the person themselves (own rules);
  --   * listed in the last 2 days by a company's own live jobs board, which
  --     only ever lists open jobs (Greenhouse, Lever, Ashby, SmartRecruiters);
  --   * or its page was checked and confirmed open in the last 3 days.
  -- Anything else (not checked yet, or a site that won't let us check) is hidden.
  if not p_include_expired then
    v_where := v_where || ' and (o.submitted_by is not null'
      || ' or (o.liveness_result = ''open'' and o.liveness_checked_at >= now() - interval ''3 days'')'
      || ' or exists (select 1 from public.opportunity_source_records r join public.opportunity_sources s on s.id = r.source_id'
      || ' where r.opportunity_id = o.id and s.lists_only_open and r.missing_since is null and r.last_seen_at >= now() - interval ''2 days''))';
  end if;
  -- Discover shows public listings plus your own; other people's private ones
  -- never appear, even for admins (they review those in the admin area).
  v_where := v_where || case when v_uid is null
    then ' and not o.is_user_submitted and o.status <> ''pending_review'''
    else ' and ((not o.is_user_submitted and o.status <> ''pending_review'') or o.submitted_by = $12)' end;
  if v_tsq is not null then v_where := v_where || ' and o.search_vector @@ $1'; end if;
  if p_categories is not null then v_where := v_where || ' and o.category = any ($2)'; end if;
  if p_arrangements is not null then v_where := v_where || ' and o.arrangement = any ($3)'; end if;
  if p_countries is not null then v_where := v_where || ' and o.country = any ($4)'; end if;
  if p_posted_within_days is not null then
    v_where := v_where || ' and coalesce(o.published_at, o.discovered_at) >= now() - make_interval(days => $10)';
  end if;
  if p_has_deadline then v_where := v_where || ' and o.deadline_at is not null'; end if;
  if p_source_keys is not null then
    v_where := v_where || ' and exists (select 1 from public.opportunity_sources s where s.id = o.primary_source_id and s.key = any ($11))';
  end if;
  if p_employment_types is not null then v_emp := v_emp || ' and e.employment_type = any ($5)'; end if;
  if p_seniority is not null then v_emp := v_emp || ' and lower(e.seniority) = any ($6)'; end if;
  if p_min_salary is not null then
    v_emp := v_emp || ' and e.salary_currency = upper($8) and public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) >= $7';
  end if;
  if p_sponsorship_only then v_emp := v_emp || ' and e.sponsorship_available is true'; end if;
  if v_emp <> '' then
    v_where := v_where || ' and exists (select 1 from public.employment_details e where e.opportunity_id = o.id' || v_emp || ')';
  end if;
  if p_min_budget is not null then
    v_where := v_where || ' and exists (select 1 from public.freelance_details f where f.opportunity_id = o.id and coalesce(f.budget_max, f.budget_min) >= $9)';
  end if;

  v_rank := case when v_tsq is not null and p_sort = 'relevance' then 'ts_rank(o.search_vector, $1)' else '0::real' end;
  v_order := case
    when p_sort = 'relevance' and v_tsq is not null then 'ts_rank(o.search_vector, $1) desc, coalesce(o.published_at, o.discovered_at) desc, o.id'
    when p_sort = 'compensation' then
      'coalesce((select public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) from public.employment_details e where e.opportunity_id = o.id),'
      || ' (select coalesce(f.budget_max, f.budget_min) from public.freelance_details f where f.opportunity_id = o.id)) desc nulls last,'
      || ' coalesce(o.published_at, o.discovered_at) desc, o.id'
    when p_sort = 'deadline' then 'o.deadline_at asc nulls last, coalesce(o.published_at, o.discovered_at) desc, o.id'
    when p_sort = 'discovered' then 'o.discovered_at desc, o.id'
    else 'coalesce(o.published_at, o.discovered_at) desc, o.id'
  end;

  -- The page: ids in order (the date index answers plain browsing directly).
  execute format(
    'select coalesce(array_agg(x.id order by x.n), ''{}''), coalesce(array_agg(x.rk order by x.n), ''{}'') from ('
    || 'select o.id, %s as rk, row_number() over (order by %s) as n from public.opportunities o where %s order by %s limit $13 offset $14'
    || ') x', v_rank, v_order, v_where, v_order)
    into v_ids, v_ranks
    using v_tsq, p_categories, p_arrangements, p_countries, p_employment_types, p_seniority, p_min_salary,
          p_salary_currency, p_min_budget, p_posted_within_days, p_source_keys, v_uid, v_limit, v_offset;
  if coalesce(array_length(v_ids, 1), 0) = 0 then return; end if;

  -- The total stops counting at 1,001 ("1,000+").
  execute format('select count(*) from (select 1 from public.opportunities o where %s limit 1001) c', v_where)
    into v_total
    using v_tsq, p_categories, p_arrangements, p_countries, p_employment_types, p_seniority, p_min_salary,
          p_salary_currency, p_min_budget, p_posted_within_days, p_source_keys, v_uid;

  -- Build the cards for this page only.
  return query
  select to_jsonb(o) - 'search_vector' - 'description' || jsonb_build_object(
           'source_key', s.key,
           'source_name', s.name,
           'employment_type', e.employment_type,
           'salary_min', e.salary_min,
           'salary_max', e.salary_max,
           'salary_currency', e.salary_currency,
           'salary_period', e.salary_period,
           'seniority', e.seniority,
           'experience_years_min', e.experience_years_min,
           'sponsorship_available', e.sponsorship_available,
           'payment_model', fd.payment_model,
           'budget_min', fd.budget_min,
           'budget_max', fd.budget_max,
           'hourly_min', fd.hourly_min,
           'hourly_max', fd.hourly_max,
           'freelance_currency', fd.currency,
           'estimated_duration', fd.estimated_duration,
           'rank', r.rk,
           'excerpt', left(regexp_replace(left(coalesce(o.description, ''), 1200), '\s+', ' ', 'g'), 280),
           'skills', coalesce((select jsonb_agg(sk.name order by sk.name) from public.opportunity_skills os
                               join public.skills sk on sk.id = os.skill_id where os.opportunity_id = o.id), '[]'::jsonb),
           'total_count', v_total
         )
  from unnest(v_ids, v_ranks) with ordinality as r(id, rk, n)
  join public.opportunities o on o.id = r.id
  left join public.opportunity_sources s on s.id = o.primary_source_id
  left join public.employment_details e on e.opportunity_id = o.id
  left join public.freelance_details fd on fd.opportunity_id = o.id
  order by r.n;
end;
$$;

revoke execute on function public.search_opportunities from public, anon;
grant execute on function public.search_opportunities to authenticated, service_role;

-- Checker queue: newest unchecked first.
create index if not exists opportunities_unchecked_new
  on public.opportunities (discovered_at desc)
  where status = 'active' and submitted_by is null and liveness_checked_at is null;
