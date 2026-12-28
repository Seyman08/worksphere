-- When no job ticks every box, the morning message says so (at most once a
-- week) and names the skills that keep coming up, instead of staying silent.
alter table public.telegram_links add column if not exists last_nudge_at timestamptz;
