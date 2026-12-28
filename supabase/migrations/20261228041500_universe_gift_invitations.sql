begin;

create table public.universe_gift_invitations (
  id uuid primary key default gen_random_uuid(),
  token_digest text not null unique check (token_digest ~ '^[0-9a-f]{64}$'),
  viewer_id uuid not null references public.site_members(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz check (expires_at > created_at),
  revoked_at timestamptz check (revoked_at >= created_at)
);

create index universe_gift_invitations_viewer_idx on public.universe_gift_invitations(viewer_id);

alter table public.universe_gift_invitations enable row level security;
revoke all on public.universe_gift_invitations from public, anon, authenticated;
grant select, insert, update on public.universe_gift_invitations to service_role;

create function public.resolve_universe_gift_invitation(digest text)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select invitation.viewer_id
  from public.universe_gift_invitations invitation
  join public.site_members member on member.user_id = invitation.viewer_id
  where invitation.token_digest = digest
    and member.role = 'viewer'
    and invitation.revoked_at is null
    and (invitation.expires_at is null or invitation.expires_at > now());
$$;

revoke all on function public.resolve_universe_gift_invitation(text) from public, anon, authenticated;
grant execute on function public.resolve_universe_gift_invitation(text) to service_role;

commit;
