-- 0010 Discovery: source registry + compliance records, ingestion,
-- expiry and search functions.

-- ---------------------------------------------------------------------------
-- Sources and their compliance records (reviewed 2026-12-14)
-- ---------------------------------------------------------------------------
insert into public.opportunity_sources (key, name, kind, homepage_url, status, poll_interval_minutes, config) values
  ('remoteok', 'Remote OK', 'public_api', 'https://remoteok.com', 'active', 360, '{}'),
  ('jobicy', 'Jobicy', 'public_api', 'https://jobicy.com', 'active', 180, '{}'),
  ('greenhouse', 'Greenhouse job boards', 'ats_board', 'https://www.greenhouse.com', 'awaiting_authorisation', 360, '{"boards": []}'),
  ('lever', 'Lever job boards', 'ats_board', 'https://www.lever.co', 'awaiting_authorisation', 360, '{"sites": []}'),
  ('ashby', 'Ashby job boards', 'ats_board', 'https://www.ashbyhq.com', 'awaiting_authorisation', 360, '{"boards": []}'),
  ('smartrecruiters', 'SmartRecruiters', 'ats_board', 'https://www.smartrecruiters.com', 'awaiting_authorisation', 360, '{"companies": []}'),
  ('user_submitted', 'Added by you', 'user_submitted', null, 'active', 1440, '{}')
on conflict (key) do update set
  name = excluded.name, kind = excluded.kind, homepage_url = excluded.homepage_url;

insert into public.source_permissions (
  source_id, access_method, requirements, commercial_use_permitted, redistribution_permitted,
  attribution_requirements, rate_limits, data_retention, geographic_coverage, application_destination,
  terms_url, last_reviewed_at, notes
)
select s.id, v.access_method, v.requirements, v.commercial, v.redistribution, v.attribution, v.rate_limits,
       v.retention, v.coverage, v.destination, v.terms_url, date '2026-12-14', v.notes
from (values
  ('remoteok', 'Public JSON API: GET https://remoteok.com/api', 'No key. Send a descriptive User-Agent.',
   true, true,
   'Link back to the Remote OK listing URL with a followed link (no rel=nofollow) and name Remote OK as the source. Do not use the Remote OK logo.',
   'Not published; poll no more than every few hours.', 'Not specified.', 'Worldwide, remote roles only.',
   'Remote OK listing page', 'https://remoteok.com/api',
   'Legal notice is embedded in the first element of the API response. Access may be suspended if attribution is missing.'),
  ('jobicy', 'Public JSON API: GET https://jobicy.com/api/jobs (cursor pagination)', 'No key.',
   true, true,
   'Credit Jobicy as the original source with a direct link. Apply buttons must go to the original Jobicy job page. Do not present listings as our own.',
   '30 requests/second per IP; sync no more than once an hour and avoid minute 00.',
   'No fixed limit. Closed or expired jobs must be marked unavailable and excluded from active listings.',
   'Worldwide, remote roles; last 7 days only, published with a 3-hour delay.',
   'Jobicy job page', 'https://jobi.cy/apidocs',
   'Free API explicitly allows commercial use and redistribution with credit; AI analysis permitted.'),
  ('greenhouse', 'Public Job Board API: GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true', 'No key; one call per employer board token.',
   null, null,
   'Link to the employer''s original posting (absolute_url).', 'Not published.', 'Not specified.',
   'Per employer.', 'Employer careers page', 'https://developers.greenhouse.io/job-board.html',
   'Documented public API intended for career sites. No explicit licence for third-party aggregation: review per employer before enabling.'),
  ('lever', 'Public Postings API: GET https://api.lever.co/v0/postings/{site}?mode=json (EU: api.eu.lever.co)', 'No key; one call per employer site.',
   null, null,
   'Link to the employer''s hosted posting (hostedUrl).', 'Not published.', 'Not specified.',
   'Per employer.', 'Employer Lever page', 'https://github.com/lever/postings-api',
   'Documented public API. No explicit licence for third-party aggregation: review per employer before enabling.'),
  ('ashby', 'Public Posting API: GET https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true', 'No key; one call per employer board.',
   null, null,
   'Link to the employer''s posting (jobUrl).', 'Not published.', 'Not specified.',
   'Per employer.', 'Employer Ashby page', 'https://developers.ashbyhq.com/docs/public-job-posting-api',
   'Documented public API. No explicit licence for third-party aggregation: review per employer before enabling.'),
  ('smartrecruiters', 'Public Posting API: GET https://api.smartrecruiters.com/v1/companies/{id}/postings (+ detail call per posting)', 'No key; one list call per employer plus one detail call per posting.',
   null, null,
   'Link to the employer''s public posting.', 'Not published; HTTP 429 when exceeded.', 'Not specified.',
   'Per employer.', 'Employer SmartRecruiters page', 'https://developers.smartrecruiters.com/docs/posting-api',
   'Documented public API. No explicit licence for third-party aggregation: review per employer before enabling.'),
  ('user_submitted', 'Entered by the user', null, true, false, null, null, 'Kept until the user deletes it.', null,
   'URL the user provides', null, 'Visible only to the user who added it.')
) as v(key, access_method, requirements, commercial, redistribution, attribution, rate_limits, retention, coverage, destination, terms_url, notes)
join public.opportunity_sources s on s.key = v.key
on conflict (source_id) do update set
  access_method = excluded.access_method, requirements = excluded.requirements,
  commercial_use_permitted = excluded.commercial_use_permitted, redistribution_permitted = excluded.redistribution_permitted,
  attribution_requirements = excluded.attribution_requirements, rate_limits = excluded.rate_limits,
  data_retention = excluded.data_retention, geographic_coverage = excluded.geographic_coverage,
  application_destination = excluded.application_destination, terms_url = excluded.terms_url,
  last_reviewed_at = excluded.last_reviewed_at, notes = excluded.notes;

alter table public.opportunity_source_records add column if not exists missing_since timestamptz;
create index if not exists opportunity_source_records_seen_idx on public.opportunity_source_records (source_id, last_seen_at);
create index if not exists employment_details_salary_idx on public.employment_details (salary_currency, salary_max);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.annualise(amount numeric, period public.pay_period)
returns numeric language sql immutable as $$
  select case period
    when 'hour' then amount * 2080
    when 'day' then amount * 260
    when 'week' then amount * 52
    when 'month' then amount * 12
    when 'year' then amount
    else null
  end;
$$;

-- Replaces an opportunity's type-specific details and skills from a payload.
-- (jsonb_populate_record ignores column defaults, so array defaults are supplied here.)
create or replace function public.apply_opportunity_details(p_opp uuid, p_item jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_skill text;
begin
  delete from public.employment_details where opportunity_id = p_opp;
  delete from public.freelance_details where opportunity_id = p_opp;
  delete from public.contract_details where opportunity_id = p_opp;
  delete from public.internship_details where opportunity_id = p_opp;

  if jsonb_typeof(p_item -> 'employment') = 'object' then
    insert into public.employment_details
    select * from jsonb_populate_record(null::public.employment_details,
      jsonb_build_object('benefits', '[]'::jsonb) || (p_item -> 'employment') || jsonb_build_object('opportunity_id', p_opp));
  end if;
  if jsonb_typeof(p_item -> 'freelance') = 'object' then
    insert into public.freelance_details
    select * from jsonb_populate_record(null::public.freelance_details,
      jsonb_build_object('deliverables', '[]'::jsonb) || (p_item -> 'freelance') || jsonb_build_object('opportunity_id', p_opp));
  end if;
  if jsonb_typeof(p_item -> 'contract') = 'object' then
    insert into public.contract_details
    select * from jsonb_populate_record(null::public.contract_details, (p_item -> 'contract') || jsonb_build_object('opportunity_id', p_opp));
  end if;
  if jsonb_typeof(p_item -> 'internship') = 'object' then
    insert into public.internship_details
    select * from jsonb_populate_record(null::public.internship_details, (p_item -> 'internship') || jsonb_build_object('opportunity_id', p_opp));
  end if;

  delete from public.opportunity_skills where opportunity_id = p_opp;
  for v_skill in select jsonb_array_elements_text(coalesce(p_item -> 'skills', '[]'::jsonb)) loop
    insert into public.skills (name, normalized_name, category)
    values (v_skill, lower(btrim(v_skill)), 'technical')
    on conflict (normalized_name) do nothing;
    insert into public.opportunity_skills (opportunity_id, skill_id, is_required)
    select p_opp, id, true from public.skills where normalized_name = lower(btrim(v_skill))
    on conflict do nothing;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ingestion: one call per batch, idempotent. Re-running the same batch
-- updates or skips; it never creates duplicate opportunities.
-- ---------------------------------------------------------------------------
create or replace function public.ingest_batch(p_source uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_opp jsonb;
  v_record record;
  v_opp_id uuid;
  v_org_id uuid;
  v_created int := 0;
  v_updated int := 0;
  v_unchanged int := 0;
  v_duplicates int := 0;
begin
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_opp := v_item -> 'opportunity';

    select id, opportunity_id, content_hash into v_record
    from public.opportunity_source_records
    where source_id = p_source and external_id = v_item ->> 'external_id';

    if found then
      if v_record.content_hash is distinct from v_item ->> 'content_hash' then
        update public.opportunities set
          category = (v_opp ->> 'category')::public.opportunity_category,
          title = v_opp ->> 'title',
          description = v_opp ->> 'description',
          organisation_name = v_opp ->> 'organisation_name',
          country = v_opp ->> 'country',
          city = v_opp ->> 'city',
          location_text = v_opp ->> 'location_text',
          arrangement = (v_opp ->> 'arrangement')::public.work_arrangement,
          industry = v_opp ->> 'industry',
          original_url = v_opp ->> 'original_url',
          apply_url = v_opp ->> 'apply_url',
          published_at = coalesce((v_opp ->> 'published_at')::timestamptz, published_at),
          deadline_at = (v_opp ->> 'deadline_at')::timestamptz,
          expires_at = (v_opp ->> 'expires_at')::timestamptz,
          last_verified_at = now(),
          status = case when status = 'removed' then status else 'active' end
        where id = v_record.opportunity_id;
        perform public.apply_opportunity_details(v_record.opportunity_id, v_item);
        update public.opportunity_source_records set
          raw_payload = v_item -> 'raw', content_hash = v_item ->> 'content_hash',
          external_url = v_item ->> 'external_url', last_seen_at = now(), missing_since = null
        where id = v_record.id;
        v_updated := v_updated + 1;
      else
        update public.opportunity_source_records set last_seen_at = now(), missing_since = null where id = v_record.id;
        update public.opportunities set
          last_verified_at = now(),
          status = case when status = 'expired' then 'active' else status end
        where id = v_record.opportunity_id;
        v_unchanged := v_unchanged + 1;
      end if;
      continue;
    end if;

    -- Same job already ingested from another source (or another board)?
    select id into v_opp_id from public.opportunities
    where dedupe_key = v_opp ->> 'dedupe_key' and not is_user_submitted;

    if found then
      v_duplicates := v_duplicates + 1;
      update public.opportunities set last_verified_at = now() where id = v_opp_id;
    else
      v_org_id := null;
      if coalesce(v_opp ->> 'organisation_name', '') <> '' then
        insert into public.organisation_records (name, normalized_name)
        values (v_opp ->> 'organisation_name', lower(btrim(v_opp ->> 'organisation_name')))
        on conflict (normalized_name, coalesce(domain, '')) do update set updated_at = now()
        returning id into v_org_id;
      end if;

      insert into public.opportunities (
        category, title, description, organisation_id, organisation_name, country, city, location_text,
        arrangement, industry, original_url, apply_url, primary_source_id, published_at, deadline_at,
        expires_at, last_verified_at, dedupe_key
      ) values (
        (v_opp ->> 'category')::public.opportunity_category, v_opp ->> 'title', v_opp ->> 'description', v_org_id,
        v_opp ->> 'organisation_name', v_opp ->> 'country', v_opp ->> 'city', v_opp ->> 'location_text',
        (v_opp ->> 'arrangement')::public.work_arrangement, v_opp ->> 'industry', v_opp ->> 'original_url',
        v_opp ->> 'apply_url', p_source, (v_opp ->> 'published_at')::timestamptz, (v_opp ->> 'deadline_at')::timestamptz,
        (v_opp ->> 'expires_at')::timestamptz, now(), v_opp ->> 'dedupe_key'
      ) returning id into v_opp_id;

      perform public.apply_opportunity_details(v_opp_id, v_item);
      v_created := v_created + 1;
    end if;

    insert into public.opportunity_source_records (opportunity_id, source_id, external_id, external_url, raw_payload, content_hash)
    values (v_opp_id, p_source, v_item ->> 'external_id', v_item ->> 'external_url', v_item -> 'raw', v_item ->> 'content_hash');
  end loop;

  return jsonb_build_object('created', v_created, 'updated', v_updated, 'unchanged', v_unchanged, 'duplicates', v_duplicates);
end;
$$;

-- Marks listings unavailable once a source no longer publishes them.
--  complete feed: anything this source didn't return in this run is gone.
--  partial feed (recent jobs only): gone after p_max_age_days unseen.
-- A listing still published by another source stays active.
create or replace function public.expire_stale_opportunities(
  p_source uuid, p_run_started timestamptz, p_complete_feed boolean, p_max_age_days integer
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_cutoff timestamptz := case when p_complete_feed then p_run_started else now() - make_interval(days => p_max_age_days) end;
  v_count integer;
begin
  update public.opportunity_source_records set missing_since = coalesce(missing_since, now())
  where source_id = p_source and last_seen_at < v_cutoff;

  with stale as (
    update public.opportunities o set status = 'expired'
    where o.status = 'active' and not o.is_user_submitted
      and (
        (o.expires_at is not null and o.expires_at < now())
        or (o.deadline_at is not null and o.deadline_at < now())
        or (
          exists (select 1 from public.opportunity_source_records r where r.opportunity_id = o.id and r.source_id = p_source and r.missing_since is not null)
          and not exists (select 1 from public.opportunity_source_records r where r.opportunity_id = o.id and r.missing_since is null)
        )
      )
    returning 1
  )
  select count(*) into v_count from stale;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Search (runs as the caller, so RLS applies)
-- ---------------------------------------------------------------------------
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
) returns setof jsonb language sql stable security invoker set search_path = '' as $$
  with q as (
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
    where (p_include_expired or o.status = 'active')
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

-- Ingestion is for the service role only.
revoke execute on function public.ingest_batch(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.expire_stale_opportunities(uuid, timestamptz, boolean, integer) from public, anon, authenticated;
revoke execute on function public.apply_opportunity_details(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_batch(uuid, jsonb) to service_role;
grant execute on function public.expire_stale_opportunities(uuid, timestamptz, boolean, integer) to service_role;
grant execute on function public.apply_opportunity_details(uuid, jsonb) to service_role;
grant execute on function public.search_opportunities to authenticated;
grant execute on function public.annualise(numeric, public.pay_period) to authenticated, service_role;
