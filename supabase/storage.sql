-- badumching: cover images live in one public Storage bucket; each user writes only inside
-- their own folder (<user id>/…). Run once in the Supabase SQL editor, after schema.sql.
-- Safe to run again.

insert into storage.buckets (id, name, public)
values ('covers', 'covers', true)
on conflict (id) do update set public = true;

drop policy if exists "covers: public read" on storage.objects;
create policy "covers: public read" on storage.objects
  for select
  using (bucket_id = 'covers');

drop policy if exists "covers: own uploads" on storage.objects;
create policy "covers: own uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "covers: own updates" on storage.objects;
create policy "covers: own updates" on storage.objects
  for update to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "covers: own deletes" on storage.objects;
create policy "covers: own deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
