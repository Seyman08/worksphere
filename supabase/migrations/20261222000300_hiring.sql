-- 0022 Hiring on Worksphere: employers post jobs and projects, people apply
-- inside Worksphere, and both sides message each other.
--
-- Flow: draft -> pending_review (employer submits) -> approved (an admin checks
-- it) -> live (employer pays, or an admin publishes it free) -> closed/expired.
-- An admin can also reject a post with a note; the employer can then fix it
-- and submit again. The public listing (an opportunities row) is only created
-- when the post goes live, so nothing unreviewed is ever visible.
--
-- Every status change goes through a function below, which checks who is
-- asking. Tables are only readable through row-level security.

insert into public.opportunity_sources (key, name, kind, homepage_url, status, poll_interval_minutes, config)
values ('worksphere', 'Worksphere', 'partner', null, 'active', 1440, '{}')
on conflict (key) do nothing;

insert into public.source_permissions (
  source_id, access_method, requirements, commercial_use_permitted, redistribution_permitted,
  attribution_requirements, rate_limits, data_retention, geographic_coverage, application_destination,
  terms_url, last_reviewed_at, notes
)
select id, 'Posted directly on Worksphere by the employer', 'Reviewed by a Worksphere admin before going live', true, true,
       null, null, 'Live for 30 days, then expired', 'Any', 'Applications are made inside Worksphere',
       null, current_date, 'Our own listings'
from public.opportunity_sources where key = 'worksphere'
on conflict (source_id) do nothing;

create table public.job_posts (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.users (id) on delete cascade,
  opportunity_id uuid unique references public.opportunities (id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'pending_review', 'approved', 'live', 'closed', 'expired', 'rejected')),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  category public.opportunity_category not null default 'employment',
  company_name text not null check (char_length(btrim(company_name)) between 1 and 200),
  company_website text check (company_website is null or company_website ~* '^https://'),
  description text not null default '' check (char_length(description) <= 20000),
  arrangement public.work_arrangement not null default 'unspecified',
  country char(2),
  location_text text check (char_length(location_text) <= 200),
  pay_min numeric(12, 2) check (pay_min >= 0),
  pay_max numeric(12, 2) check (pay_max >= 0),
  pay_currency char(3),
  pay_period public.pay_period,
  deadline date,
  cover_letter text not null default 'optional' check (cover_letter in ('off', 'optional', 'required')),
  accepts_proposals boolean not null default false,
  review_note text check (char_length(review_note) <= 2000),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.users (id) on delete set null,
  paid_at timestamptz,
  payment_reference text,
  live_from timestamptz,
  live_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_post_pay_valid check (pay_min is null or pay_max is null or pay_min <= pay_max)
);
create index job_posts_employer_idx on public.job_posts (employer_id, created_at desc);
create index job_posts_status_idx on public.job_posts (status, submitted_at);
create trigger job_posts_updated_at before update on public.job_posts
  for each row execute function public.set_updated_at();

create table public.job_post_questions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.job_posts (id) on delete cascade,
  position smallint not null default 0,
  prompt text not null check (char_length(btrim(prompt)) between 3 and 300),
  kind text not null default 'text' check (kind in ('text', 'yes_no')),
  required boolean not null default true,
  created_at timestamptz not null default now()
);
create index job_post_questions_post_idx on public.job_post_questions (post_id, position);

create table public.hosted_applications (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.job_posts (id) on delete cascade,
  applicant_id uuid not null references public.users (id) on delete cascade,
  pipeline_application_id uuid references public.applications (id) on delete set null,
  cv_version_id uuid references public.document_versions (id) on delete set null,
  cv_file_name text,
  cover_letter text check (char_length(cover_letter) <= 10000),
  proposal_amount numeric(12, 2) check (proposal_amount >= 0),
  proposal_currency char(3),
  proposal_days integer check (proposal_days between 1 and 3650),
  proposal_text text check (char_length(proposal_text) <= 10000),
  answers jsonb not null default '[]'::jsonb,
  -- What the employer sees of the applicant, copied when they apply (the
  -- employer can't read anyone's profile directly).
  applicant_snapshot jsonb not null default '{}'::jsonb,
  stage text not null default 'new' check (stage in ('new', 'shortlisted', 'interview', 'offer', 'hired', 'rejected')),
  stage_changed_at timestamptz not null default now(),
  rating smallint check (rating between 1 and 5),
  withdrawn_at timestamptz,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (post_id, applicant_id)
);
create index hosted_applications_applicant_idx on public.hosted_applications (applicant_id, created_at desc);
create index hosted_applications_post_idx on public.hosted_applications (post_id, stage, created_at desc);
create trigger hosted_applications_updated_at before update on public.hosted_applications
  for each row execute function public.set_updated_at();

-- Employer-only notes. Applicants never see these.
create table public.hosted_application_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.hosted_applications (id) on delete cascade,
  author_id uuid not null references public.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index hosted_application_notes_app_idx on public.hosted_application_notes (application_id, created_at);

create table public.hosted_messages (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.hosted_applications (id) on delete cascade,
  sender_id uuid not null references public.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index hosted_messages_app_idx on public.hosted_messages (application_id, created_at);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.owns_job_post(p_post uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.job_posts p where p.id = p_post and p.employer_id = (select auth.uid()));
$$;

create or replace function public.hosted_role(p_app uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when a.applicant_id = (select auth.uid()) then 'applicant'
    when p.employer_id = (select auth.uid()) then 'employer'
  end
  from public.hosted_applications a join public.job_posts p on p.id = a.post_id
  where a.id = p_app;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security (reads, and draft editing)
-- ---------------------------------------------------------------------------

alter table public.job_posts enable row level security;
alter table public.job_post_questions enable row level security;
alter table public.hosted_applications enable row level security;
alter table public.hosted_application_notes enable row level security;
alter table public.hosted_messages enable row level security;

create policy job_posts_read on public.job_posts for select to authenticated
  using (status = 'live' or employer_id = (select auth.uid()) or (select public.is_staff()));
create policy job_posts_insert on public.job_posts for insert to authenticated
  with check (employer_id = (select auth.uid()) and status = 'draft');
create policy job_posts_edit on public.job_posts for update to authenticated
  using (employer_id = (select auth.uid()) and status in ('draft', 'rejected'))
  with check (employer_id = (select auth.uid()) and status in ('draft', 'rejected'));
create policy job_posts_delete on public.job_posts for delete to authenticated
  using (employer_id = (select auth.uid()) and status in ('draft', 'rejected'));

create policy job_post_questions_read on public.job_post_questions for select to authenticated
  using (exists (select 1 from public.job_posts p where p.id = post_id
                 and (p.status = 'live' or p.employer_id = (select auth.uid()) or (select public.is_staff()))));
create policy job_post_questions_write on public.job_post_questions for all to authenticated
  using (exists (select 1 from public.job_posts p where p.id = post_id and p.employer_id = (select auth.uid()) and p.status in ('draft', 'rejected')))
  with check (exists (select 1 from public.job_posts p where p.id = post_id and p.employer_id = (select auth.uid()) and p.status in ('draft', 'rejected')));

create policy hosted_applications_read on public.hosted_applications for select to authenticated
  using (applicant_id = (select auth.uid()) or (select public.owns_job_post(post_id)) or (select public.is_staff()));

create policy hosted_notes_read on public.hosted_application_notes for select to authenticated
  using (exists (select 1 from public.hosted_applications a join public.job_posts p on p.id = a.post_id
                 where a.id = application_id and p.employer_id = (select auth.uid())));

create policy hosted_messages_read on public.hosted_messages for select to authenticated
  using ((select public.hosted_role(application_id)) is not null);

-- Employers edit the content of their own drafts; status and payment columns
-- only change through the functions below. (Tables get full rights by default,
-- so take those away first.)
revoke all on public.job_posts, public.job_post_questions, public.hosted_applications,
              public.hosted_application_notes, public.hosted_messages from anon, authenticated;
grant select, delete on public.job_posts to authenticated;
grant insert (employer_id, title, category, company_name, company_website, description, arrangement, country, location_text,
              pay_min, pay_max, pay_currency, pay_period, deadline, cover_letter, accepts_proposals)
  on public.job_posts to authenticated;
grant update (title, category, company_name, company_website, description, arrangement, country, location_text,
              pay_min, pay_max, pay_currency, pay_period, deadline, cover_letter, accepts_proposals)
  on public.job_posts to authenticated;
grant select, insert, update, delete on public.job_post_questions to authenticated;
grant select on public.hosted_applications, public.hosted_application_notes, public.hosted_messages to authenticated;
grant all on public.job_posts, public.job_post_questions, public.hosted_applications,
             public.hosted_application_notes, public.hosted_messages to service_role;

-- ---------------------------------------------------------------------------
-- Employer: submit for review, close
-- ---------------------------------------------------------------------------

create or replace function public.submit_job_post(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.job_posts;
begin
  select * into v from public.job_posts where id = p_post and employer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v.status not in ('draft', 'rejected') then raise exception 'wrong_status' using errcode = 'P0001'; end if;
  if char_length(btrim(v.description)) < 50 then raise exception 'description_too_short' using errcode = 'P0001'; end if;
  update public.job_posts set status = 'pending_review', submitted_at = now(), review_note = null where id = p_post;
end;
$$;

create or replace function public.close_job_post(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.job_posts;
begin
  select * into v from public.job_posts where id = p_post for update;
  if not found or (v.employer_id <> auth.uid() and not public.is_staff()) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v.status not in ('live', 'approved', 'pending_review') then raise exception 'wrong_status' using errcode = 'P0001'; end if;
  update public.job_posts set status = 'closed' where id = p_post;
  if v.opportunity_id is not null then
    update public.opportunities set status = 'expired' where id = v.opportunity_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: review
-- ---------------------------------------------------------------------------

create or replace function public.review_job_post(p_post uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not p_approve and coalesce(btrim(p_note), '') = '' then raise exception 'note_required' using errcode = 'P0001'; end if;
  update public.job_posts
     set status = case when p_approve then 'approved' else 'rejected' end,
         review_note = nullif(btrim(left(coalesce(p_note, ''), 2000)), ''),
         reviewed_at = now(), reviewed_by = auth.uid()
   where id = p_post and status = 'pending_review';
  if not found then raise exception 'wrong_status' using errcode = 'P0001'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Going live: after payment (server only) or published free by an admin.
-- Creates the public listing and its pay details.
-- ---------------------------------------------------------------------------

create or replace function public.activate_job_post(p_post uuid, p_payment_reference text default null, p_days integer default 30)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v public.job_posts;
  v_opp uuid;
  v_source uuid;
  v_pay boolean;
  v_until timestamptz := now() + make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
begin
  -- Service role (payment webhook) or an admin publishing for free.
  if auth.uid() is not null and not public.is_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v from public.job_posts where id = p_post for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v.status = 'live' then return v.opportunity_id; end if; -- payment notified twice
  if v.status <> 'approved' then raise exception 'wrong_status' using errcode = 'P0001'; end if;

  select id into v_source from public.opportunity_sources where key = 'worksphere';
  insert into public.opportunities (
    category, title, description, organisation_name, country, location_text, arrangement,
    primary_source_id, published_at, deadline_at, expires_at, status, dedupe_key,
    is_user_submitted, submitted_by, risk_status
  ) values (
    v.category, v.title, v.description, v.company_name, v.country, v.location_text, v.arrangement,
    v_source, now(), case when v.deadline is null then null else (v.deadline + 1)::timestamptz end, v_until, 'active',
    'worksphere:' || v.id, false, v.employer_id, 'information_available'
  ) returning id into v_opp;

  v_pay := v.pay_min is not null or v.pay_max is not null;
  if v.category in ('freelance', 'gig') then
    insert into public.freelance_details (opportunity_id, payment_model, budget_min, budget_max, hourly_min, hourly_max, currency)
    values (v_opp,
            case when v.pay_period = 'hour' then 'hourly' when v_pay then 'fixed' end,
            case when v.pay_period = 'hour' then null else v.pay_min end,
            case when v.pay_period = 'hour' then null else v.pay_max end,
            case when v.pay_period = 'hour' then v.pay_min end,
            case when v.pay_period = 'hour' then v.pay_max end,
            case when v_pay then v.pay_currency end);
  elsif v.category in ('contract', 'consulting') then
    insert into public.contract_details (opportunity_id, rate_min, rate_max, rate_currency, rate_period)
    values (v_opp, v.pay_min, v.pay_max, case when v_pay then v.pay_currency end, case when v_pay then v.pay_period end);
  elsif v.category = 'internship' then
    insert into public.internship_details (opportunity_id, programme_type, stipend_min, stipend_max, stipend_currency, stipend_period)
    values (v_opp, 'internship', v.pay_min, v.pay_max, case when v_pay then v.pay_currency end, case when v_pay then v.pay_period end);
  else
    insert into public.employment_details (opportunity_id, salary_min, salary_max, salary_currency, salary_period)
    values (v_opp, v.pay_min, v.pay_max, case when v_pay then v.pay_currency end, case when v_pay then v.pay_period end);
  end if;

  update public.job_posts
     set status = 'live', opportunity_id = v_opp, live_from = now(), live_until = v_until,
         paid_at = case when p_payment_reference is not null then now() end,
         payment_reference = p_payment_reference
   where id = p_post;
  return v_opp;
end;
$$;

-- Daily: posts past their 30 days are taken down.
create or replace function public.expire_job_posts()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  with gone as (
    update public.job_posts set status = 'expired'
    where status = 'live' and live_until < now()
    returning opportunity_id
  ), opp as (
    update public.opportunities o set status = 'expired' from gone where o.id = gone.opportunity_id returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Applicant: apply, withdraw
-- ---------------------------------------------------------------------------

create or replace function public.apply_to_job_post(
  p_post uuid,
  p_cv_version uuid default null,
  p_cover_letter text default null,
  p_answers jsonb default '[]'::jsonb,
  p_proposal_amount numeric default null,
  p_proposal_currency text default null,
  p_proposal_days integer default null,
  p_proposal_text text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v public.job_posts;
  v_cv record;
  v_q record;
  v_answer text;
  v_answers jsonb := '[]'::jsonb;
  v_snapshot jsonb;
  v_kind public.application_kind;
  v_pipeline uuid;
  v_app uuid;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select * into v from public.job_posts where id = p_post;
  if not found or v.status <> 'live' or v.live_until < now() then raise exception 'not_open' using errcode = 'P0001'; end if;
  if v.employer_id = v_uid then raise exception 'own_post' using errcode = 'P0001'; end if;
  if exists (select 1 from public.hosted_applications where post_id = p_post and applicant_id = v_uid) then
    raise exception 'already_applied' using errcode = 'P0001';
  end if;

  -- The CV must be one of the applicant's own documents.
  if p_cv_version is not null then
    select dv.id, dv.file_name into v_cv
    from public.document_versions dv join public.documents d on d.id = dv.document_id
    where dv.id = p_cv_version and dv.user_id = v_uid and d.deleted_at is null;
    if not found then raise exception 'cv_not_found' using errcode = 'P0001'; end if;
  end if;
  if v.cover_letter = 'required' and coalesce(btrim(p_cover_letter), '') = '' then
    raise exception 'cover_letter_required' using errcode = 'P0001';
  end if;
  if v.accepts_proposals and p_proposal_amount is null then
    raise exception 'proposal_required' using errcode = 'P0001';
  end if;

  -- Answers are matched to this post's questions; anything else is ignored.
  for v_q in select id, prompt, kind, required from public.job_post_questions where post_id = p_post order by position, created_at loop
    select btrim(left(e->>'answer', 3000)) into v_answer
    from jsonb_array_elements(case when jsonb_typeof(p_answers) = 'array' then p_answers else '[]'::jsonb end) e
    where e->>'question_id' = v_q.id::text
    limit 1;
    if v_q.kind = 'yes_no' and v_answer is not null and v_answer not in ('yes', 'no') then v_answer := null; end if;
    if v_q.required and coalesce(v_answer, '') = '' then raise exception 'answer_required' using errcode = 'P0001'; end if;
    v_answers := v_answers || jsonb_build_object('question_id', v_q.id, 'prompt', v_q.prompt, 'kind', v_q.kind, 'answer', coalesce(v_answer, ''));
  end loop;

  select jsonb_build_object(
           'name', coalesce(nullif(btrim(u.full_name), ''), split_part(u.email, '@', 1)),
           'email', u.email,
           'headline', cp.headline,
           'location', coalesce(cp.location_text, concat_ws(', ', cp.city, cp.country)),
           'phone', cp.phone,
           'summary', left(cp.summary, 2000),
           'years_experience', cp.years_experience,
           'career_level', cp.career_level,
           'skills', coalesce((select jsonb_agg(sk.name order by sk.name) from public.profile_skills ps
                               join public.skills sk on sk.id = ps.skill_id where ps.user_id = u.id), '[]'::jsonb)
         )
    into v_snapshot
  from public.users u left join public.candidate_profiles cp on cp.user_id = u.id
  where u.id = v_uid;

  -- Also track it in the applicant's own pipeline.
  v_kind := case when v.category in ('freelance', 'gig', 'consulting') then 'freelance' else 'employment' end;
  if v_kind = 'employment' then
    insert into public.applications (user_id, kind, opportunity_id, title, organisation_name, status, applied_at, cover_letter, cv_document_version_id, notes)
    values (v_uid, v_kind, v.opportunity_id, v.title, v.company_name, 'applied', now(), nullif(btrim(p_cover_letter), ''), p_cv_version, 'Applied on Worksphere.')
    returning id into v_pipeline;
  else
    insert into public.applications (user_id, kind, opportunity_id, title, organisation_name, status, proposal_submitted_at,
                                     proposed_budget, budget_currency, proposal_content, notes)
    values (v_uid, v_kind, v.opportunity_id, v.title, v.company_name, 'proposal_submitted', now(),
            p_proposal_amount, upper(nullif(btrim(p_proposal_currency), '')), nullif(btrim(coalesce(p_proposal_text, p_cover_letter)), ''), 'Applied on Worksphere.')
    returning id into v_pipeline;
  end if;

  insert into public.hosted_applications (
    post_id, applicant_id, pipeline_application_id, cv_version_id, cv_file_name, cover_letter,
    proposal_amount, proposal_currency, proposal_days, proposal_text, answers, applicant_snapshot
  ) values (
    p_post, v_uid, v_pipeline, p_cv_version, v_cv.file_name, nullif(btrim(left(p_cover_letter, 10000)), ''),
    p_proposal_amount, upper(nullif(btrim(p_proposal_currency), '')), p_proposal_days, nullif(btrim(left(p_proposal_text, 10000)), ''),
    v_answers, v_snapshot
  ) returning id into v_app;
  return v_app;
end;
$$;

create or replace function public.withdraw_hosted_application(p_app uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.hosted_applications;
begin
  select * into v from public.hosted_applications where id = p_app and applicant_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v.withdrawn_at is not null then return; end if;
  update public.hosted_applications set withdrawn_at = now() where id = p_app;
  if v.pipeline_application_id is not null then
    update public.applications set status = 'withdrawn' where id = v.pipeline_application_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Employer: stages, rating, notes
-- ---------------------------------------------------------------------------

create or replace function public.set_hosted_stage(p_app uuid, p_stage text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.hosted_applications;
  v_kind public.application_kind;
  v_status text;
begin
  if p_stage not in ('new', 'shortlisted', 'interview', 'offer', 'hired', 'rejected') then raise exception 'bad_stage' using errcode = '22023'; end if;
  select a.* into v from public.hosted_applications a join public.job_posts p on p.id = a.post_id
  where a.id = p_app and p.employer_id = auth.uid() for update of a;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v.withdrawn_at is not null then raise exception 'withdrawn' using errcode = 'P0001'; end if;
  if v.stage = p_stage then return; end if;
  update public.hosted_applications set stage = p_stage, stage_changed_at = now() where id = p_app;

  -- Keep the applicant's own tracker in step.
  if v.pipeline_application_id is not null then
    select kind into v_kind from public.applications where id = v.pipeline_application_id;
    v_status := case v_kind
      when 'employment' then case p_stage when 'interview' then 'interview' when 'offer' then 'offer' when 'hired' then 'offer' when 'rejected' then 'rejected' end
      else case p_stage when 'shortlisted' then 'client_engaged' when 'interview' then 'discussion' when 'offer' then 'negotiation' when 'hired' then 'awarded' when 'rejected' then 'declined' end
    end;
    if v_status is not null then
      update public.applications set status = v_status,
             outcome = case when p_stage = 'hired' then coalesce(outcome, 'Hired through Worksphere') else outcome end
      where id = v.pipeline_application_id;
    end if;
  end if;
end;
$$;

create or replace function public.rate_hosted_application(p_app uuid, p_rating smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_rating is not null and (p_rating < 1 or p_rating > 5) then raise exception 'bad_rating' using errcode = '22023'; end if;
  update public.hosted_applications a set rating = p_rating
  from public.job_posts p
  where a.id = p_app and p.id = a.post_id and p.employer_id = auth.uid();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.add_hosted_note(p_app uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if public.hosted_role(p_app) is distinct from 'employer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.hosted_application_notes (application_id, author_id, body)
  values (p_app, auth.uid(), btrim(left(p_body, 5000))) returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Messages (both sides)
-- ---------------------------------------------------------------------------

create or replace function public.send_hosted_message(p_app uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if public.hosted_role(p_app) is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.hosted_messages (application_id, sender_id, body)
  values (p_app, auth.uid(), btrim(left(p_body, 5000))) returning id into v_id;
  update public.hosted_applications set last_message_at = now() where id = p_app;
  return v_id;
end;
$$;

create or replace function public.mark_hosted_messages_read(p_app uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.hosted_role(p_app) is null then return; end if;
  update public.hosted_messages set read_at = now()
  where application_id = p_app and sender_id <> auth.uid() and read_at is null;
end;
$$;

revoke execute on function public.owns_job_post(uuid), public.hosted_role(uuid), public.submit_job_post(uuid), public.close_job_post(uuid),
  public.review_job_post(uuid, boolean, text), public.activate_job_post(uuid, text, integer), public.expire_job_posts(),
  public.apply_to_job_post(uuid, uuid, text, jsonb, numeric, text, integer, text), public.withdraw_hosted_application(uuid),
  public.set_hosted_stage(uuid, text), public.rate_hosted_application(uuid, smallint), public.add_hosted_note(uuid, text),
  public.send_hosted_message(uuid, text), public.mark_hosted_messages_read(uuid)
  from public, anon;
grant execute on function public.owns_job_post(uuid), public.hosted_role(uuid), public.submit_job_post(uuid), public.close_job_post(uuid),
  public.review_job_post(uuid, boolean, text), public.activate_job_post(uuid, text, integer),
  public.apply_to_job_post(uuid, uuid, text, jsonb, numeric, text, integer, text), public.withdraw_hosted_application(uuid),
  public.set_hosted_stage(uuid, text), public.rate_hosted_application(uuid, smallint), public.add_hosted_note(uuid, text),
  public.send_hosted_message(uuid, text), public.mark_hosted_messages_read(uuid)
  to authenticated;
grant execute on function public.activate_job_post(uuid, text, integer), public.expire_job_posts() to service_role;
-- Server only (functions are granted to signed-in users by default).
revoke execute on function public.expire_job_posts() from authenticated;
