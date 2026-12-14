-- 0005 Documents, communications, reminders, notifications, AI generations.

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind public.document_kind not null,
  name text not null check (char_length(name) between 1 and 200),
  description text,
  tags text[] not null default '{}',
  target_role text,
  profile_variant_id uuid references public.profile_variants (id) on delete set null,
  is_preferred boolean not null default false,
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index documents_user_idx on public.documents (user_id, kind) where deleted_at is null;
create unique index documents_one_preferred_cv on public.documents (user_id) where is_preferred and kind = 'cv' and deleted_at is null;
create trigger documents_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain', 'text/markdown', 'image/png', 'image/jpeg'
  )),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  checksum_sha256 text,
  origin text not null default 'upload' check (origin in ('upload', 'ai_generated', 'editor')),
  ai_generation_id uuid,
  created_at timestamptz not null default now(),
  unique (document_id, version_number)
);
create trigger document_versions_append_only before update on public.document_versions
  for each row execute function public.prevent_mutation();

alter table public.documents
  add constraint documents_current_version_fk foreign key (current_version_id)
  references public.document_versions (id) on delete set null;
alter table public.applications
  add constraint applications_cv_version_fk foreign key (cv_document_version_id)
  references public.document_versions (id) on delete set null;

create table public.application_documents (
  application_id uuid not null references public.applications (id) on delete cascade,
  document_version_id uuid not null references public.document_versions (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  purpose text not null default 'attachment' check (purpose in ('cv', 'cover_letter', 'proposal', 'portfolio', 'attachment')),
  attached_at timestamptz not null default now(),
  primary key (application_id, document_version_id)
);

-- OAuth tokens are encrypted by the app (AES-256-GCM) before storage and the
-- ciphertext column is never granted to client roles (see RLS migration).
create table public.email_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  provider text not null check (provider in ('gmail', 'outlook')),
  email_address text not null,
  status text not null default 'active' check (status in ('active', 'revoked', 'error', 'reauth_required')),
  scopes text[] not null default '{}',
  token_ciphertext text,
  token_expires_at timestamptz,
  sync_cursor text,
  last_synced_at timestamptz,
  last_error text,
  connected_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, provider, email_address)
);

create table public.email_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  communication_id uuid,
  -- pixel_requested is recorded as exactly that; it is never shown as "read".
  event_type text not null check (event_type in ('sent', 'delivered', 'bounced', 'pixel_requested', 'link_clicked', 'reply_received')),
  provider text,
  provider_message_id text,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index email_events_application_idx on public.email_events (application_id, occurred_at desc);
create trigger email_events_append_only before update on public.email_events
  for each row execute function public.prevent_mutation();

create table public.communication_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  channel text not null check (channel in ('email', 'phone', 'message', 'meeting', 'platform', 'other')),
  counterpart_name text,
  counterpart_email text,
  subject text,
  body text,
  classification text check (classification in ('interview_invite', 'rejection', 'assessment', 'offer', 'follow_up', 'general')),
  origin text not null default 'manual' check (origin in ('manual', 'gmail', 'outlook', 'platform')),
  integration_id uuid references public.email_integrations (id) on delete set null,
  external_message_id text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index communication_records_application_idx on public.communication_records (application_id, occurred_at desc);
create unique index communication_records_external on public.communication_records (user_id, integration_id, external_message_id)
  where external_message_id is not null;
alter table public.email_events
  add constraint email_events_communication_fk foreign key (communication_id)
  references public.communication_records (id) on delete cascade;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  saved_opportunity_id uuid references public.saved_opportunities (id) on delete cascade,
  kind text not null default 'custom' check (kind in (
    'follow_up', 'interview', 'assessment', 'proposal_deadline', 'client_response',
    'contract_milestone', 'opportunity_expiry', 'custom')),
  title text not null check (char_length(title) between 1 and 200),
  notes text,
  due_at timestamptz not null,
  snoozed_until timestamptz,
  completed_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reminders_due_idx on public.reminders (due_at) where completed_at is null and notified_at is null;
create index reminders_user_idx on public.reminders (user_id, due_at) where completed_at is null;
create trigger reminders_updated_at before update on public.reminders
  for each row execute function public.set_updated_at();

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link_path text check (link_path is null or link_path ~ '^/'),
  reminder_id uuid references public.reminders (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.notification_preferences (
  user_id uuid primary key references public.users (id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default true,
  browser_enabled boolean not null default false,
  email_digest text not null default 'instant' check (email_digest in ('instant', 'daily', 'weekly', 'off')),
  -- Per-type overrides, e.g. {"opportunity_expiry": {"email": false}}
  type_overrides jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('cv_analysis', 'cv_tailoring', 'cover_letter', 'proposal', 'interview_prep', 'email_classification')),
  application_id uuid references public.applications (id) on delete set null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  provider text not null,
  model text not null,
  input_refs jsonb not null default '{}'::jsonb,
  output text,
  output_structured jsonb,
  status text not null default 'draft' check (status in ('pending', 'draft', 'approved', 'discarded', 'failed')),
  approved_at timestamptz,
  input_tokens integer,
  output_tokens integer,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_generations_user_idx on public.ai_generations (user_id, created_at desc);
create trigger ai_generations_updated_at before update on public.ai_generations
  for each row execute function public.set_updated_at();
-- document_versions.ai_generation_id is a soft reference (no FK) because
-- versions are append-only and must not be rewritten when a draft is deleted.
