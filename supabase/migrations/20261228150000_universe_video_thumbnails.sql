begin;

alter table public.memories
  add column thumbnail_path text,
  add constraint memories_video_thumbnail_path check (
    thumbnail_path is null or (
      storage_path is not null
      and mime_type is not null and mime_type like 'video/%'
      and length(thumbnail_path) between 8 and 1024
      and right(thumbnail_path, 5) = '.webp'
      and position('/' in thumbnail_path) > 1
      and split_part(thumbnail_path, '/', 1) = split_part(storage_path, '/', 1)
    )
  );

create function private.clear_replaced_video_thumbnail() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.storage_path is distinct from old.storage_path or new.mime_type is distinct from old.mime_type then
    new.thumbnail_path = null;
  end if;
  return new;
end;
$$;

create trigger clear_replaced_video_thumbnail
before update of storage_path, mime_type on public.memories
for each row execute function private.clear_replaced_video_thumbnail();

commit;
