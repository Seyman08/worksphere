-- 0014 Reminders, notifications delivery and listing report counts.

-- ---------------------------------------------------------------------------
-- Reminders: manual ones, plus automatic ones kept in step with the dates
-- users already enter (follow-ups, interviews, saved-listing deadlines).
-- ---------------------------------------------------------------------------
alter table public.reminders add column if not exists origin text not null default 'manual'
  check (origin in ('manual', 'auto'));
-- Identifies an automatic reminder's source, e.g. "follow_up:<application id>".
alter table public.reminders add column if not exists auto_key text;
alter table public.reminders add column if not exists emailed_at timestamptz;
create unique index if not exists reminders_auto_key on public.reminders (user_id, auto_key) where auto_key is not null;
create index if not exists reminders_email_idx on public.reminders (notified_at) where emailed_at is null and notified_at is not null;

-- Creates, moves or removes one automatic reminder. A changed date reopens it.
create or replace function public.upsert_auto_reminder(
  p_user uuid, p_key text, p_kind text, p_title text, p_notes text, p_due timestamptz,
  p_application uuid, p_saved uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_due is null then
    delete from public.reminders where user_id = p_user and auto_key = p_key and completed_at is null;
    return;
  end if;
  insert into public.reminders (user_id, origin, auto_key, kind, title, notes, due_at, application_id, saved_opportunity_id)
  values (p_user, 'auto', p_key, p_kind, left(p_title, 200), p_notes, p_due, p_application, p_saved)
  on conflict (user_id, auto_key) where auto_key is not null do update
    set title = excluded.title,
        notes = excluded.notes,
        kind = excluded.kind,
        due_at = excluded.due_at,
        notified_at = case when public.reminders.due_at is distinct from excluded.due_at then null else public.reminders.notified_at end,
        emailed_at = case when public.reminders.due_at is distinct from excluded.due_at then null else public.reminders.emailed_at end,
        completed_at = case when public.reminders.due_at is distinct from excluded.due_at then null else public.reminders.completed_at end,
        snoozed_until = case when public.reminders.due_at is distinct from excluded.due_at then null else public.reminders.snoozed_until end;
end;
$$;
revoke all on function public.upsert_auto_reminder(uuid, text, text, text, text, timestamptz, uuid, uuid) from public, anon, authenticated;

create or replace function public.sync_application_reminders()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  closed boolean;
  item jsonb;
  at_time timestamptz;
  keep text[] := '{}';
  label text;
begin
  closed := new.deleted_at is not null or new.status in ('offer', 'rejected', 'withdrawn', 'no_response', 'awarded', 'declined');
  if closed then
    delete from public.reminders where application_id = new.id and origin = 'auto' and completed_at is null;
    return new;
  end if;

  label := new.title || coalesce(' at ' || new.organisation_name, '');
  perform public.upsert_auto_reminder(
    new.user_id, 'follow_up:' || new.id, 'follow_up', 'Follow up: ' || label, null, new.follow_up_at, new.id, null);

  -- One reminder a day before each upcoming interview (or an hour before, if that's sooner).
  for item in select * from jsonb_array_elements(coalesce(new.interview_details, '[]'::jsonb)) loop
    begin
      at_time := (item ->> 'at')::timestamptz;
    exception when others then
      at_time := null;
    end;
    continue when at_time is null or at_time < now();
    keep := keep || ('interview:' || new.id || ':' || to_char(at_time at time zone 'utc', 'YYYYMMDDHH24MI'));
    perform public.upsert_auto_reminder(
      new.user_id,
      'interview:' || new.id || ':' || to_char(at_time at time zone 'utc', 'YYYYMMDDHH24MI'),
      'interview',
      case when new.kind = 'freelance' then 'Client call: ' else 'Interview: ' end || coalesce(item ->> 'kind', '') || ' for ' || label,
      'Starts ' || to_char(at_time at time zone 'utc', 'Dy DD Mon YYYY, HH24:MI') || ' UTC' || coalesce('. ' || nullif(item ->> 'location', ''), ''),
      greatest(at_time - interval '1 day', least(now(), at_time - interval '1 hour')),
      new.id, null);
  end loop;
  delete from public.reminders
  where application_id = new.id and origin = 'auto' and auto_key like 'interview:%'
    and completed_at is null and not (auto_key = any (keep));
  return new;
end;
$$;

create trigger applications_sync_reminders
  after insert or update of follow_up_at, interview_details, status, deleted_at, title, organisation_name
  on public.applications for each row execute function public.sync_application_reminders();

create or replace function public.sync_saved_reminders()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  opp record;
begin
  select title, organisation_name, deadline_at into opp from public.opportunities where id = new.opportunity_id;
  perform public.upsert_auto_reminder(
    new.user_id, 'saved_follow_up:' || new.id, 'follow_up', 'Look again: ' || coalesce(opp.title, 'saved opportunity'),
    null, new.follow_up_at, null, new.id);
  if tg_op = 'INSERT' and opp.deadline_at is not null and opp.deadline_at > now() then
    perform public.upsert_auto_reminder(
      new.user_id, 'deadline:' || new.id, 'opportunity_expiry', 'Deadline soon: ' || coalesce(opp.title, 'saved opportunity'),
      'Closes ' || to_char(opp.deadline_at at time zone 'utc', 'Dy DD Mon YYYY') || ' (UTC)',
      greatest(opp.deadline_at - interval '2 days', least(now(), opp.deadline_at - interval '2 hours')), null, new.id);
  end if;
  return new;
end;
$$;

create trigger saved_sync_reminders
  after insert or update of follow_up_at on public.saved_opportunities
  for each row execute function public.sync_saved_reminders();

-- ---------------------------------------------------------------------------
-- Delivery: due reminders become in-app notifications.
-- Called for the signed-in user on each page load, and for everyone by cron.
-- ---------------------------------------------------------------------------
create or replace function public.deliver_due_reminders(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  delivered integer;
begin
  with due as (
    update public.reminders r
    set notified_at = now()
    where r.completed_at is null and r.notified_at is null and r.due_at <= now()
      and (r.snoozed_until is null or r.snoozed_until <= now())
      and (p_user is null or r.user_id = p_user)
    returning r.id, r.user_id, r.title, r.notes, r.application_id, r.kind
  ), apps as (
    select d.*, a.kind as app_kind from due d left join public.applications a on a.id = d.application_id
  )
  insert into public.notifications (user_id, type, title, body, link_path, reminder_id)
  select apps.user_id, 'reminder:' || apps.kind, apps.title, apps.notes,
         case when apps.application_id is null then '/reminders'
              when apps.app_kind = 'freelance' then '/freelance/' || apps.application_id
              else '/applications/' || apps.application_id end,
         apps.id
  from apps
  left join public.notification_preferences p on p.user_id = apps.user_id
  where coalesce(p.in_app_enabled, true);
  get diagnostics delivered = row_count;
  return delivered;
end;
$$;
revoke all on function public.deliver_due_reminders(uuid) from public, anon, authenticated;
grant execute on function public.deliver_due_reminders(uuid) to service_role;

create or replace function public.deliver_my_due_reminders()
returns integer language sql security definer set search_path = '' as $$
  select case when auth.uid() is null then 0 else public.deliver_due_reminders(auth.uid()) end;
$$;
revoke all on function public.deliver_my_due_reminders() from public, anon;
grant execute on function public.deliver_my_due_reminders() to authenticated;

-- Users may also clear notifications in bulk.
create or replace function public.mark_all_notifications_read()
returns void language sql security invoker set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- ---------------------------------------------------------------------------
-- Listing reports: users only see their own reports, but everyone may see how
-- many open reports a listing has (a risk signal).
-- ---------------------------------------------------------------------------
create or replace function public.opportunity_open_report_count(p_opportunity uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case when public.can_view_opportunity(p_opportunity)
    then (select count(distinct user_id)::int from public.opportunity_reports where opportunity_id = p_opportunity and status in ('open', 'reviewing'))
    else 0 end;
$$;
revoke all on function public.opportunity_open_report_count(uuid) from public, anon;
grant execute on function public.opportunity_open_report_count(uuid) to authenticated;
