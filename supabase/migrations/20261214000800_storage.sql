-- 0008 Private storage buckets. Objects live under "<user_id>/..." and only
-- their owner can read or write them. Downloads use short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('documents', 'documents', false, 20971520, array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain', 'text/markdown', 'image/png', 'image/jpeg'
  ]),
  ('avatars', 'avatars', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy storage_own_read on storage.objects for select to authenticated
  using (bucket_id in ('documents', 'avatars')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy storage_own_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('documents', 'avatars')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy storage_own_update on storage.objects for update to authenticated
  using (bucket_id in ('documents', 'avatars')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy storage_own_delete on storage.objects for delete to authenticated
  using (bucket_id in ('documents', 'avatars')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
