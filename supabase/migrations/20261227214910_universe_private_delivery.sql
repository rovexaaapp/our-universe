begin;

alter table public.universe_settings
  add column gift_content jsonb not null default '{}'::jsonb,
  add constraint universe_settings_gift_content_object check (jsonb_typeof(gift_content) = 'object');

alter table public.memories
  add column message text check (length(btrim(message)) between 1 and 16000);

-- This clock is separate from the surprise table and gives members no early message access.
create function public.universe_release_clock() returns bigint
language sql stable security invoker set search_path = '' as $$
  select floor(extract(epoch from statement_timestamp()) * 1000)::bigint
  where (select private.is_site_member());
$$;
revoke all on function public.universe_release_clock() from public, anon, authenticated;
grant execute on function public.universe_release_clock() to authenticated;

commit;
