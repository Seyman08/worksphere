-- Nigerian employers' job boards, each one checked by hand on 27 Dec 2026
-- (open jobs, and how many are in Nigeria):
--   Greenhouse EU: Moniepoint (48, 30 in Nigeria), pawaPay (4)
--   Greenhouse:    ALX Africa (14, 4), NewGlobe (12, 12), Jumia (25, 9)
--   Workable:      Renmoney (103, 77), FairMoney (45, 30)
--   SmartRecruiters: PalmPay (1)
-- Moniepoint and pawaPay sit on Greenhouse's EU servers, which the old
-- entries didn't know about, so those entries are replaced.

create or replace function pg_temp.board_list(p_key text, p_field text) returns jsonb language sql as $$
  select coalesce(s.config -> p_field, '[]'::jsonb) from public.opportunity_sources s where s.key = p_key
$$;

create or replace function pg_temp.set_boards(p_key text, p_field text, p_drop text[], p_add jsonb) returns void language sql as $$
  update public.opportunity_sources s
  set config = jsonb_set(
        coalesce(s.config, '{}'::jsonb) - 'boardFails' || jsonb_build_object('boardFails',
          coalesce(s.config -> 'boardFails', '{}'::jsonb) - p_drop),
        array[p_field],
        coalesce((
          select jsonb_agg(e)
          from jsonb_array_elements(coalesce(s.config -> p_field, '[]'::jsonb)) e
          where lower(coalesce(e ->> 'id', e #>> '{}')) <> all (p_drop)
        ), '[]'::jsonb) || p_add)
  where s.key = p_key;
$$;

select pg_temp.set_boards('greenhouse', 'boards',
  array['moniepoint', 'pawapay', 'alxafrica', 'newglobesandbox', 'jumia'],
  '[{"id": "moniepoint", "region": "eu", "name": "Moniepoint"},
    {"id": "pawapay", "region": "eu", "name": "pawaPay"},
    {"id": "alxafrica", "name": "ALX Africa"},
    {"id": "newglobesandbox", "name": "NewGlobe"},
    {"id": "jumia", "name": "Jumia"}]'::jsonb);

select pg_temp.set_boards('workable', 'accounts',
  array['renmoney', 'fairmoney', 'kuda'],
  '[{"id": "renmoney", "name": "Renmoney"}, {"id": "fairmoney", "name": "FairMoney"}, {"id": "kuda", "name": "Kuda"}]'::jsonb);

select pg_temp.set_boards('smartrecruiters', 'companies',
  array['palmpay'],
  '[{"id": "PalmPay", "name": "PalmPay"}]'::jsonb);

create or replace function public.discover_ats_boards(p_since timestamptz default now() - interval '45 days')
returns table (ats text, board text, seen integer)
language sql stable security definer set search_path = '' as $$
  with src as (
    select concat_ws(' ', o.original_url, o.apply_url, left(o.description, 20000)) as t
    from public.opportunities o
    where o.discovered_at >= p_since and o.submitted_by is null
  ), found as (
    select 'greenhouse' as ats, lower(m[1]) as board from src, regexp_matches(t, '(?:boards|job-boards)\.greenhouse\.io/([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'greenhouse', lower(m[1]) from src, regexp_matches(t, 'greenhouse\.io/embed/job_(?:app|board)\?for=([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    -- Boards on Greenhouse's EU servers (added with region "eu").
    select 'greenhouse-eu', lower(m[1]) from src, regexp_matches(t, 'job-boards\.eu\.greenhouse\.io/([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'lever', lower(m[1]) from src, regexp_matches(t, '//jobs\.lever\.co/([A-Za-z0-9_.-]{2,60})', 'g') m
    union all
    select 'ashby', m[1] from src, regexp_matches(t, 'jobs\.ashbyhq\.com/([A-Za-z0-9_.-]{2,60})', 'g') m
    union all
    select 'workable', lower(m[1]) from src, regexp_matches(t, 'apply\.workable\.com/([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'smartrecruiters', m[1] from src, regexp_matches(t, '(?:jobs|careers)\.smartrecruiters\.com/([A-Za-z0-9_-]{2,60})', 'g') m
    union all
    select 'recruitee', lower(m[1]) from src, regexp_matches(t, '//([A-Za-z0-9-]{2,60})\.recruitee\.com', 'g') m
    union all
    select 'personio', lower(m[1]) from src, regexp_matches(t, '//([A-Za-z0-9-]{2,60})\.jobs\.personio\.(?:de|com)', 'g') m
    union all
    select 'breezy', lower(m[1]) from src, regexp_matches(t, '//([A-Za-z0-9-]{2,60})\.breezy\.hr', 'g') m
  )
  select ats, board, count(*)::integer as seen
  from found
  where board !~* '^(embed|api|jobs|j|careers|v1|widget|apply|static|assets|oauth|login|search|en|en-us|en-gb|www|app|help|support|blog|status|marketplace)$'
  group by ats, board
  order by count(*) desc;
$$;
revoke execute on function public.discover_ats_boards(timestamptz) from public, anon, authenticated;
grant execute on function public.discover_ats_boards(timestamptz) to service_role;
