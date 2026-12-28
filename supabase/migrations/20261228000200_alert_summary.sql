-- Alerts say "no new jobs for X today" once a day, so this records when the
-- last message (with jobs or without) went out.
alter table public.saved_searches add column if not exists last_summary_at timestamptz;

-- Alerts saved with a name but no search words were checked against every
-- new listing. They're now for the job in their name (the alerts runner reads
-- the name when there are no words); this makes the saved search say so too.
update public.saved_searches
   set query = 'q=' || replace(replace(replace(btrim(name), '%', '%25'), '&', '%26'), ' ', '+')
 where query = '' and btrim(name) <> '' and name <> 'All listings';
