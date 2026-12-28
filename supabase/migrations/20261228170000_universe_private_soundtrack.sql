begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('universe-soundtrack', 'universe-soundtrack', false, 2097152, array['audio/mpeg']);

create policy "Members can play the private soundtrack" on storage.objects
for select to authenticated using (
  bucket_id = 'universe-soundtrack'
  and name = 'background-loop.mp3'
  and (select private.is_site_member())
);

commit;
