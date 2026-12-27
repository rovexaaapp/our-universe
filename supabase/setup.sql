-- Our Universe: additive setup for the dedicated Supabase project.
-- Run once in Supabase SQL Editor. Does not touch existing application tables.
create extension if not exists pgcrypto;

create table if not exists public.site_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','viewer')) default 'viewer',
  created_at timestamptz not null default now()
);
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  memory_date date,
  description text,
  storage_path text,
  mime_type text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.love_reasons (
  id uuid primary key default gen_random_uuid(),
  reason text not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.star_notes (
  id uuid primary key default gen_random_uuid(),
  message text not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.daily_letters (
  id uuid primary key default gen_random_uuid(),
  letter_date date not null unique check (letter_date >= date '2027-01-01' and letter_date < date '2028-01-01'),
  message text not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.planets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date,
  description text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create schema if not exists private;
create or replace function private.is_site_member()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.site_members m where m.user_id = (select auth.uid())); $$;
create or replace function private.is_site_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.role = 'admin'); $$;
revoke all on function private.is_site_member() from public;
revoke all on function private.is_site_admin() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_site_member() to authenticated;
grant execute on function private.is_site_admin() to authenticated;

alter table public.site_members enable row level security;
alter table public.memories enable row level security;
alter table public.love_reasons enable row level security;
alter table public.star_notes enable row level security;
alter table public.daily_letters enable row level security;
alter table public.planets enable row level security;

grant select on public.site_members to authenticated;
grant select, insert, update, delete on public.memories, public.love_reasons, public.star_notes, public.daily_letters, public.planets to authenticated;

 drop policy if exists "Members can read own membership" on public.site_members;
create policy "Members can read own membership" on public.site_members for select to authenticated using (user_id = (select auth.uid()));
-- Membership changes are deliberately not available through the public client API.

do $$ declare t text; begin
 foreach t in array array['memories','love_reasons','star_notes','daily_letters','planets'] loop
   execute format('drop policy if exists %I on public.%I', 'Members can read '||t, t);
   if t = 'daily_letters' then
     execute format('create policy %I on public.%I for select to authenticated using ((select private.is_site_member()) and (letter_date <= ((now() at time zone %L)::date) or (select private.is_site_admin())))', 'Members can read unlocked daily letters', t, 'Africa/Cairo');
   else
     execute format('create policy %I on public.%I for select to authenticated using ((select private.is_site_member()))', 'Members can read '||t, t);
   end if;
   execute format('drop policy if exists %I on public.%I', 'Admins can insert '||t, t);
   execute format('create policy %I on public.%I for insert to authenticated with check ((select private.is_site_admin()) and created_by = (select auth.uid()))', 'Admins can insert '||t, t);
   execute format('drop policy if exists %I on public.%I', 'Admins can update '||t, t);
   execute format('create policy %I on public.%I for update to authenticated using ((select private.is_site_admin())) with check ((select private.is_site_admin()))', 'Admins can update '||t, t);
   execute format('drop policy if exists %I on public.%I', 'Admins can delete '||t, t);
   execute format('create policy %I on public.%I for delete to authenticated using ((select private.is_site_admin()))', 'Admins can delete '||t, t);
 end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('universe-media','universe-media',false,83886080,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public=false, file_size_limit=83886080, allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Members can view universe media" on storage.objects;
create policy "Members can view universe media" on storage.objects for select to authenticated
using (bucket_id = 'universe-media' and (select private.is_site_member()));
drop policy if exists "Admins can upload universe media to own folder" on storage.objects;
create policy "Admins can upload universe media to own folder" on storage.objects for insert to authenticated
with check (bucket_id = 'universe-media' and (select private.is_site_admin()) and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Admins can update universe media in own folder" on storage.objects;
create policy "Admins can update universe media in own folder" on storage.objects for update to authenticated
using (bucket_id = 'universe-media' and (select private.is_site_admin()) and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'universe-media' and (select private.is_site_admin()) and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Admins can delete universe media in own folder" on storage.objects;
create policy "Admins can delete universe media in own folder" on storage.objects for delete to authenticated
using (bucket_id = 'universe-media' and (select private.is_site_admin()) and (storage.foldername(name))[1] = (select auth.uid())::text);

-- IMPORTANT: after creating your first Auth user, add yourself as admin from SQL Editor:
-- insert into public.site_members (user_id, role)
-- values ('YOUR_AUTH_USER_UUID_HERE', 'admin');
-- Add the recipient as viewer only after you decide which email/account she will use:
-- insert into public.site_members (user_id, role) values ('RECIPIENT_AUTH_USER_UUID_HERE', 'viewer');


-- After creating your own user in Authentication > Users, copy its UUID and run:
-- INSERT INTO public.site_members (user_id, role) VALUES ('YOUR_USER_UUID', 'admin');
-- To invite the recipient, first create her Auth user, then run:
-- INSERT INTO public.site_members (user_id, role) VALUES ('RECIPIENT_USER_UUID', 'viewer');
-- Do not expose the service-role key in the website.
