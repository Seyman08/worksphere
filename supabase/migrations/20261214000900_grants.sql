-- 0009 Explicit privileges for the API roles.
--
-- Newer Supabase projects no longer grant table privileges to anon /
-- authenticated automatically. Grant them explicitly here; Row Level Security
-- (migration 0007) still decides which rows each user can touch.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Future tables created by later migrations get the same baseline.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- Anonymous visitors: only active plans, for the pricing page.
revoke all on all tables in schema public from anon;
grant select on public.subscription_plans to anon;

-- Re-apply the column-level limits from 0007 (the table-wide grants above
-- would otherwise widen them).
revoke update on public.users from authenticated;
grant update (full_name, primary_mode, onboarding_completed_at) on public.users to authenticated;

revoke all on public.email_integrations from authenticated;
grant select (id, user_id, provider, email_address, status, scopes, last_synced_at, last_error, connected_at, revoked_at)
  on public.email_integrations to authenticated;
grant delete on public.email_integrations to authenticated;

revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke update on public.ai_generations from authenticated;
grant update (status, approved_at, output) on public.ai_generations to authenticated;

-- Internal trigger helpers are not callable through the API.
revoke execute on function public.handle_new_auth_user() from authenticated, anon;
revoke execute on function public.handle_auth_user_email_change() from authenticated, anon;
