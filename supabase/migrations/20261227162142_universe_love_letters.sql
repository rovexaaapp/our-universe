begin;

-- Retain historical rows and their release policies while restricting the archive to Pop.
create policy "Archived daily letters are admin only" on public.daily_letters
  as restrictive for select to authenticated using ((select private.is_site_admin()));

-- One-visit letters use explicit publication and a separate collection.
create table public.love_letters (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  message text not null check (length(btrim(message)) between 1 and 16000),
  sort_order integer not null default 0,
  published boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.love_letters enable row level security;
revoke all on table public.love_letters from public, anon, authenticated;
grant select, delete on table public.love_letters to authenticated;
grant insert (title, message, sort_order, published),
      update (title, message, sort_order, published) on table public.love_letters to authenticated;

create policy "Members read published love letters" on public.love_letters
  for select to authenticated using ((select private.is_site_admin()) or (published and (select private.is_site_member())));
create policy "Admins insert love letters" on public.love_letters
  for insert to authenticated with check ((select private.is_site_admin()) and created_by = (select auth.uid()));
create policy "Admins update love letters" on public.love_letters
  for update to authenticated using ((select private.is_site_admin())) with check ((select private.is_site_admin()));
create policy "Admins delete love letters" on public.love_letters
  for delete to authenticated using ((select private.is_site_admin()));

commit;
