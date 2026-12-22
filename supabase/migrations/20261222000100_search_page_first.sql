-- 0020 Discover search: pick the page first, then build it.
-- The previous version built the full result (whole row as JSON, a cleaned-up
-- excerpt of the description and the skills list) for EVERY matching listing
-- before taking the 20 to show. With thousands of long descriptions that ran
-- past the database time limit. Now only the sort keys are worked out for all
-- matches; the heavy part runs for the rows on the page only.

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
  -- Only ids and sort keys for every match: cheap.
  filtered as (
    select o.id, o.published_at, o.discovered_at, o.deadline_at,
           public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) as annual_salary,
           f.budget_min, f.budget_max,
           case when q.tsq is null then 0 else ts_rank(o.search_vector, q.tsq) end as rank
    from public.opportunities o
    cross join q
    cross join viewer v
    left join public.opportunity_sources s on s.id = o.primary_source_id
    left join public.employment_details e on e.opportunity_id = o.id
    left join public.freelance_details f on f.opportunity_id = o.id
    where (p_include_expired or o.status = 'active')
      -- Discover shows public listings plus your own; other people's private
      -- ones never appear, even for admins (they review those in the admin area).
      and ((not o.is_user_submitted and o.status <> 'pending_review') or (v.uid is not null and o.submitted_by = v.uid))
      and (q.tsq is null or o.search_vector @@ q.tsq)
      and (p_categories is null or o.category = any (p_categories))
      and (p_arrangements is null or o.arrangement = any (p_arrangements))
      and (p_countries is null or o.country = any (p_countries))
      and (p_employment_types is null or e.employment_type = any (p_employment_types))
      and (p_seniority is null or lower(e.seniority) = any (p_seniority))
      and (p_min_salary is null or (
            e.salary_currency = upper(p_salary_currency)
            and public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) >= p_min_salary))
      and (p_min_budget is null or coalesce(f.budget_max, f.budget_min) >= p_min_budget)
      and (p_posted_within_days is null or coalesce(o.published_at, o.discovered_at) >= now() - make_interval(days => p_posted_within_days))
      and (not p_sponsorship_only or e.sponsorship_available is true)
      and (not p_has_deadline or o.deadline_at is not null)
      and (p_source_keys is null or s.key = any (p_source_keys))
  ),
  counted as (
    select count(*) as total from filtered
  ),
  page as (
    select f.*,
           row_number() over (
             order by
               case when p_sort = 'relevance' then f.rank end desc nulls last,
               case when p_sort = 'compensation' then coalesce(f.annual_salary, f.budget_max, f.budget_min) end desc nulls last,
               case when p_sort = 'deadline' then f.deadline_at end asc nulls last,
               case when p_sort = 'discovered' then f.discovered_at end desc,
               coalesce(f.published_at, f.discovered_at) desc,
               f.id
           ) as pos
    from filtered f
    order by pos
    limit least(greatest(p_limit, 1), 300) offset greatest(p_offset, 0)
  )
  -- The heavy part, for the page only.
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
           'annual_salary', p.annual_salary,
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
  order by p.pos;
$$;

revoke execute on function public.search_opportunities from public, anon;
grant execute on function public.search_opportunities to authenticated, service_role;
