begin;

alter table public.daily_letters add column published boolean not null default true;
alter table public.star_notes add column published boolean not null default true, add column sort_order integer not null default 0;
alter table public.love_reasons add column published boolean not null default true, add column sort_order integer not null default 0;
alter table public.planets add column world_key text;
alter table public.planets add constraint planet_rendering_key check (
  world_key in ('home','beginning','distance','reunion','love','memories','reasons','letters','future','midnight')
);
create unique index planets_rendering_key_unique on public.planets(world_key) where world_key is not null;

-- Restrictive policies also apply when another permissive policy grants row access.
create policy "Letter publication gate" on public.daily_letters as restrictive for select to authenticated
using (
  (select private.is_site_admin())
  or (published and letter_date <= (now() at time zone 'Africa/Cairo')::date)
);
create policy "Note publication gate" on public.star_notes as restrictive for select to authenticated
using (published or (select private.is_site_admin()));
create policy "Reason publication gate" on public.love_reasons as restrictive for select to authenticated
using (published or (select private.is_site_admin()));

create table public.universe_wishes (
  id uuid primary key default gen_random_uuid(),
  message text not null check (length(btrim(message)) between 1 and 16000),
  published boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create table public.universe_surprise (
  id uuid primary key default gen_random_uuid(),
  key text not null unique default 'new-year-2027' check (key = 'new-year-2027'),
  message text not null check (length(btrim(message)) between 1 and 16000),
  published boolean not null default false,
  release_at timestamptz generated always as (timestamp '2027-01-01 00:00:00' at time zone 'Africa/Cairo') stored,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create table public.universe_settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique default 'public-copy' check (key = 'public-copy'),
  site_title text not null check (length(btrim(site_title)) between 1 and 120),
  dedication text not null check (length(btrim(dedication)) between 1 and 120),
  intro_text text not null check (length(btrim(intro_text)) between 1 and 1500),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

do $$
declare
  table_name text;
  condition text;
begin
  foreach table_name in array array['universe_wishes','universe_surprise','universe_settings']
  loop
    condition := case table_name
      when 'universe_wishes' then 'published'
      when 'universe_surprise' then '(published and now() >= release_at)'
      else 'true'
    end;
    execute format('alter table public.%I enable row level security',table_name);
    execute format('revoke all on public.%I from anon, public',table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated',table_name);
    execute format('create policy "Member access" on public.%I for select to authenticated using ((select private.is_site_admin()) or ((select private.is_site_member()) and %s))', table_name,condition);
    execute format('create policy "Admin insert" on public.%I for insert to authenticated with check ((select private.is_site_admin()) and created_by = (select auth.uid()))',table_name);
    execute format('create policy "Admin update" on public.%I for update to authenticated using ((select private.is_site_admin())) with check ((select private.is_site_admin()) and created_by = (select auth.uid()))',table_name);
    execute format('create policy "Admin delete" on public.%I for delete to authenticated using ((select private.is_site_admin()))',table_name);
  end loop;
end $$;

commit;
