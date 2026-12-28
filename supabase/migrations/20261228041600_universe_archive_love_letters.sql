begin;

-- Keep the existing letters and owner editor after retiring the visitor collection.
alter policy "Members read published love letters" on public.love_letters
  using ((select private.is_site_admin()));
alter policy "Members read published love letters" on public.love_letters
  rename to "Admins read archived love letters";

commit;
