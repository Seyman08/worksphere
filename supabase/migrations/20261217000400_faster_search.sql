-- 0019 Faster Discover search.
-- The search ran the row-level visibility checks once per listing (and once per
-- joined detail row), which timed out as listings grew. It now applies the
-- same visibility rule once, inside the function.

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
    select o.*, s.key as source_key, s.name as source_name,
           e.employment_type, e.salary_min, e.salary_max, e.salary_currency, e.salary_period, e.seniority,
           e.experience_years_min, e.sponsorship_available,
           f.payment_model, f.budget_min, f.budget_max, f.hourly_min, f.hourly_max, f.currency as freelance_currency,
           f.estimated_duration,
           public.annualise(coalesce(e.salary_max, e.salary_min), e.salary_period) as annual_salary,
           case when q.tsq is null then 0 else ts_rank(o.search_vector, q.tsq) end as rank
    from public.opportunities o
    cross join q
    left join public.opportunity_sources s on s.id = o.primary_source_id
    left join public.employment_details e on e.opportunity_id = o.id
    left join public.freelance_details f on f.opportunity_id = o.id
    cross join viewer v
    where (p_include_expired or o.status = 'active')
      -- Visibility checked once per search instead of once per row. Discover shows
      -- public listings plus your own; other people's private ones never appear,
      -- even for admins (they review those in the admin area).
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
  )
  select to_jsonb(r) - 'search_vector' - 'description' || jsonb_build_object(
           'excerpt', left(regexp_replace(coalesce(r.description, ''), '\s+', ' ', 'g'), 280),
           'skills', coalesce((select jsonb_agg(sk.name order by sk.name) from public.opportunity_skills os
                               join public.skills sk on sk.id = os.skill_id where os.opportunity_id = r.id), '[]'::jsonb),
           'total_count', count(*) over ()
         )
  from filtered r
  order by
    case when p_sort = 'relevance' then r.rank end desc nulls last,
    case when p_sort = 'compensation' then coalesce(r.annual_salary, r.budget_max, r.budget_min) end desc nulls last,
    case when p_sort = 'deadline' then r.deadline_at end asc nulls last,
    case when p_sort = 'discovered' then r.discovered_at end desc,
    coalesce(r.published_at, r.discovered_at) desc,
    r.id
  limit least(greatest(p_limit, 1), 300) offset greatest(p_offset, 0);
$$;


revoke execute on function public.search_opportunities from public, anon;
grant execute on function public.search_opportunities to authenticated, service_role;

-- Newest-first browsing without sorting every active listing.
create index if not exists opportunities_active_recent
  on public.opportunities ((coalesce(published_at, discovered_at)) desc, id)
  where status = 'active';

-- Evaluate the staff check once per query rather than once per row.
drop policy if exists opportunities_read on public.opportunities;
create policy opportunities_read on public.opportunities for select to authenticated
  using ((not is_user_submitted and status <> 'pending_review')
         or submitted_by = (select auth.uid()) or (select public.is_staff()));
