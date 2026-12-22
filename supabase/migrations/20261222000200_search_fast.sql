-- 0021 Discover search, faster again.
-- * Detail tables (employment, freelance, source) are only looked at when a
--   filter or sort needs them, instead of joined for every listing.
-- * The total stops counting at 1,001 ("1,000+"), so a big result set costs
--   the same as a small one.
-- * The page is picked with a plain ORDER BY ... LIMIT, then only those rows
--   are built into results.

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
) returns setof jsonb language sql stable security definer set search_path = '' as $$
  with viewer as (
    select auth.uid() as uid
  ),
  q as (
    select case when coalesce(btrim(p_query), '') = '' then null else websearch_to_tsquery('simple', p_query) end as tsq
  ),
  filtered as (
    select o.id,
           coalesce(o.published_at, o.discovered_at) as posted,
           o.discovered_at, o.deadline_at,
           case when q.tsq is null or p_sort <> 'relevance' then 0 else ts_rank(o.search_vector, q.tsq) end as rank,
           case when p_sort = 'compensation' then coalesce(
             (select public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) from public.employment_details e where e.opportunity_id = o.id),
             (select coalesce(f.budget_max, f.budget_min) from public.freelance_details f where f.opportunity_id = o.id)
           ) end as pay
    from public.opportunities o
    cross join q
    cross join viewer v
    where (p_include_expired or o.status = 'active')
      -- Discover shows public listings plus your own; other people's private
      -- ones never appear, even for admins (they review those in the admin area).
      and ((not o.is_user_submitted and o.status <> 'pending_review') or (v.uid is not null and o.submitted_by = v.uid))
      and (q.tsq is null or o.search_vector @@ q.tsq)
      and (p_categories is null or o.category = any (p_categories))
      and (p_arrangements is null or o.arrangement = any (p_arrangements))
      and (p_countries is null or o.country = any (p_countries))
      and (p_posted_within_days is null or coalesce(o.published_at, o.discovered_at) >= now() - make_interval(days => p_posted_within_days))
      and (not p_has_deadline or o.deadline_at is not null)
      and (p_source_keys is null or exists (
            select 1 from public.opportunity_sources s where s.id = o.primary_source_id and s.key = any (p_source_keys)))
      and ((p_employment_types is null and p_seniority is null and p_min_salary is null and not p_sponsorship_only) or exists (
            select 1 from public.employment_details e
            where e.opportunity_id = o.id
              and (p_employment_types is null or e.employment_type = any (p_employment_types))
              and (p_seniority is null or lower(e.seniority) = any (p_seniority))
              and (p_min_salary is null or (
                    e.salary_currency = upper(p_salary_currency)
                    and public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) >= p_min_salary))
              and (not p_sponsorship_only or e.sponsorship_available is true)))
      and (p_min_budget is null or exists (
            select 1 from public.freelance_details f
            where f.opportunity_id = o.id and coalesce(f.budget_max, f.budget_min) >= p_min_budget))
  ),
  counted as (
    select count(*) as total from (select 1 from filtered limit 1001) x
  ),
  page as (
    select f.* from filtered f
    order by
      case when p_sort = 'relevance' then f.rank end desc nulls last,
      case when p_sort = 'compensation' then f.pay end desc nulls last,
      case when p_sort = 'deadline' then f.deadline_at end asc nulls last,
      case when p_sort = 'discovered' then f.discovered_at end desc,
      f.posted desc,
      f.id
    limit least(greatest(p_limit, 1), 300) offset greatest(p_offset, 0)
  )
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
           'rank', p.rank,
           'excerpt', left(regexp_replace(left(coalesce(o.description, ''), 1200), '\s+', ' ', 'g'), 280),
           'skills', coalesce((select jsonb_agg(sk.name order by sk.name) from public.opportunity_skills os
                               join public.skills sk on sk.id = os.skill_id where os.opportunity_id = o.id), '[]'::jsonb),
           'total_count', c.total
         )
  from page p
  join public.opportunities o on o.id = p.id
  left join public.opportunity_sources s on s.id = o.primary_source_id
  left join public.employment_details e on e.opportunity_id = o.id
  left join public.freelance_details fd on fd.opportunity_id = o.id
  cross join counted c
  order by
    case when p_sort = 'relevance' then p.rank end desc nulls last,
    case when p_sort = 'compensation' then p.pay end desc nulls last,
    case when p_sort = 'deadline' then p.deadline_at end asc nulls last,
    case when p_sort = 'discovered' then p.discovered_at end desc,
    p.posted desc,
    p.id;
$$;

revoke execute on function public.search_opportunities from public, anon;
grant execute on function public.search_opportunities to authenticated, service_role;

-- The "Sources" filter uses this (keyword search already has a GIN index).
create index if not exists opportunities_primary_source on public.opportunities (primary_source_id);
