-- 0007 Row Level Security. Every table in public has RLS enabled; access is
-- denied unless a policy below grants it. The service role bypasses RLS and
-- is used only by server code (ingestion, webhooks, account deletion).

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables a user owns outright (full CRUD on own rows)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'candidate_profiles', 'profile_skills', 'work_experiences', 'educations',
    'certifications', 'portfolio_items', 'profile_variants',
    'opportunity_collections', 'documents', 'communication_records', 'reminders'
  ] loop
    execute format($p$create policy own_select on public.%1$I for select to authenticated
      using (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy own_insert on public.%1$I for insert to authenticated
      with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy own_update on public.%1$I for update to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy own_delete on public.%1$I for delete to authenticated
      using (user_id = (select auth.uid()))$p$, t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users, roles, subscriptions
-- ---------------------------------------------------------------------------
create policy users_select on public.users for select to authenticated
  using (id = (select auth.uid()) or public.is_staff());
create policy users_update on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Users may only change these columns themselves.
revoke update on public.users from authenticated;
grant update (full_name, primary_mode, onboarding_completed_at) on public.users to authenticated;

create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy user_roles_admin_write on public.user_roles for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy plans_read on public.subscription_plans for select to anon, authenticated
  using (is_active or public.is_staff());
create policy plans_admin_write on public.subscription_plans for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

-- Subscriptions change only through the billing webhook (service role).
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());

-- ---------------------------------------------------------------------------
-- Shared reference data
-- ---------------------------------------------------------------------------
create policy skills_read on public.skills for select to authenticated using (true);
create policy skills_insert on public.skills for insert to authenticated
  with check (normalized_name = lower(btrim(normalized_name)));

create policy sources_read on public.opportunity_sources for select to authenticated using (true);
create policy sources_admin on public.opportunity_sources for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy source_permissions_staff on public.source_permissions for select to authenticated using (public.is_staff());
create policy source_permissions_admin on public.source_permissions for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy sync_logs_staff on public.source_sync_logs for select to authenticated using (public.is_staff());

create policy organisations_read on public.organisation_records for select to authenticated using (true);
create policy clients_read on public.client_records for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Opportunities: ingested listings are visible to all signed-in users;
-- user-submitted listings only to their submitter (and staff).
-- ---------------------------------------------------------------------------
create or replace function public.can_view_opportunity(opp_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.opportunities o
    where o.id = opp_id
      and ((not o.is_user_submitted and o.status <> 'pending_review')
           or o.submitted_by = auth.uid()
           or public.is_staff())
  );
$$;

create policy opportunities_read on public.opportunities for select to authenticated
  using ((not is_user_submitted and status <> 'pending_review')
         or submitted_by = (select auth.uid()) or public.is_staff());
create policy opportunities_submit on public.opportunities for insert to authenticated
  with check (is_user_submitted and submitted_by = (select auth.uid()));
create policy opportunities_edit_own on public.opportunities for update to authenticated
  using (is_user_submitted and submitted_by = (select auth.uid()))
  with check (is_user_submitted and submitted_by = (select auth.uid()));
create policy opportunities_delete_own on public.opportunities for delete to authenticated
  using (is_user_submitted and submitted_by = (select auth.uid()));
create policy opportunities_staff on public.opportunities for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

do $$
declare t text;
begin
  foreach t in array array['employment_details', 'freelance_details', 'contract_details', 'internship_details', 'opportunity_skills'] loop
    execute format($p$create policy detail_read on public.%1$I for select to authenticated
      using (public.can_view_opportunity(opportunity_id))$p$, t);
    execute format($p$create policy detail_write_own on public.%1$I for all to authenticated
      using (exists (select 1 from public.opportunities o where o.id = opportunity_id
                     and o.is_user_submitted and o.submitted_by = (select auth.uid())))
      with check (exists (select 1 from public.opportunities o where o.id = opportunity_id
                     and o.is_user_submitted and o.submitted_by = (select auth.uid())))$p$, t);
  end loop;
end;
$$;

-- Raw source payloads are internal.
create policy source_records_staff on public.opportunity_source_records for select to authenticated using (public.is_staff());

create policy reports_insert on public.opportunity_reports for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'open' and public.can_view_opportunity(opportunity_id));
create policy reports_select on public.opportunity_reports for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy reports_staff_update on public.opportunity_reports for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- ---------------------------------------------------------------------------
-- Pipeline: ownership plus cross-row ownership checks
-- ---------------------------------------------------------------------------
create policy saved_select on public.saved_opportunities for select to authenticated
  using (user_id = (select auth.uid()));
create policy saved_insert on public.saved_opportunities for insert to authenticated
  with check (user_id = (select auth.uid())
    and public.can_view_opportunity(opportunity_id)
    and (collection_id is null or exists (select 1 from public.opportunity_collections c
         where c.id = collection_id and c.user_id = (select auth.uid()))));
create policy saved_update on public.saved_opportunities for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and (collection_id is null or exists (select 1 from public.opportunity_collections c
         where c.id = collection_id and c.user_id = (select auth.uid()))));
create policy saved_delete on public.saved_opportunities for delete to authenticated
  using (user_id = (select auth.uid()));

create policy applications_select on public.applications for select to authenticated
  using (user_id = (select auth.uid()));
create policy applications_insert on public.applications for insert to authenticated
  with check (user_id = (select auth.uid())
    and (opportunity_id is null or public.can_view_opportunity(opportunity_id)));
create policy applications_update on public.applications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and (opportunity_id is null or public.can_view_opportunity(opportunity_id)));
create policy applications_delete on public.applications for delete to authenticated
  using (user_id = (select auth.uid()));

-- Events: read and append only. No update/delete policy exists.
create policy events_select on public.application_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy events_insert on public.application_events for insert to authenticated
  with check (user_id = (select auth.uid()) and origin = 'manual'
    and exists (select 1 from public.applications a where a.id = application_id and a.user_id = (select auth.uid())));

create policy versions_select on public.document_versions for select to authenticated
  using (user_id = (select auth.uid()));
create policy versions_insert on public.document_versions for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.documents d where d.id = document_id and d.user_id = (select auth.uid()))
    and storage_path like ((select auth.uid())::text || '/%'));
create policy versions_delete on public.document_versions for delete to authenticated
  using (user_id = (select auth.uid()));

create policy app_docs_select on public.application_documents for select to authenticated
  using (user_id = (select auth.uid()));
create policy app_docs_insert on public.application_documents for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.applications a where a.id = application_id and a.user_id = (select auth.uid()))
    and exists (select 1 from public.document_versions v where v.id = document_version_id and v.user_id = (select auth.uid())));
create policy app_docs_delete on public.application_documents for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Integrations, notifications, AI, activity
-- ---------------------------------------------------------------------------
-- Connections are created by the server after OAuth; users can view and revoke.
create policy email_integrations_select on public.email_integrations for select to authenticated
  using (user_id = (select auth.uid()));
create policy email_integrations_delete on public.email_integrations for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.email_integrations from anon, authenticated;
grant select (id, user_id, provider, email_address, status, scopes, last_synced_at, last_error, connected_at, revoked_at)
  on public.email_integrations to authenticated;
grant delete on public.email_integrations to authenticated;

create policy email_events_select on public.email_events for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notification_prefs_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_prefs_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy ai_select on public.ai_generations for select to authenticated
  using (user_id = (select auth.uid()));
create policy ai_update on public.ai_generations for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_delete on public.ai_generations for delete to authenticated
  using (user_id = (select auth.uid()));
-- Generations are created by the server-side AI module only.
revoke update on public.ai_generations from authenticated;
grant update (status, approved_at, output) on public.ai_generations to authenticated;

create policy activity_select on public.user_activity for select to authenticated
  using (user_id = (select auth.uid()));
create policy activity_insert on public.user_activity for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy audit_staff on public.audit_logs for select to authenticated using (public.is_staff());
create policy jobs_staff on public.background_job_logs for select to authenticated using (public.is_staff());

-- Anonymous visitors get nothing except active plans (pricing page).
revoke all on all tables in schema public from anon;
grant select on public.subscription_plans to anon;
