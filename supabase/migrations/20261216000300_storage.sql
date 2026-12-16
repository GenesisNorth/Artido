-- =============================================================================
-- ART I DO · 0003 · Storage buckets
--   media    : public marketing photos and video (D7). Staff upload.
--   receipts : private payment evidence. Uploaded by server code (service role);
--              only staff can read, through short-lived signed URLs.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 52428800,  -- 50 MB (short videos)
   array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm']),
  ('receipts', 'receipts', false, 5242880,  -- 5 MB
   array['image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;

create policy "public reads media" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'media');

create policy "staff uploads media" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and public.is_staff());

create policy "staff updates media" on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and public.is_staff());

create policy "staff deletes media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and public.is_staff());

create policy "staff reads receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and public.is_staff());
