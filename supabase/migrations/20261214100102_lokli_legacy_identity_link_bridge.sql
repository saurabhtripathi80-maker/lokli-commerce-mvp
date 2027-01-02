-- Verified one-to-one bridge for existing MySQL/Manus users migrating to Supabase.
-- No email/phone matching or client-supplied identity mapping is permitted.

create table if not exists private.legacy_identity_links (
  auth_user_id uuid primary key references auth.users(id) on delete restrict,
  legacy_user_id integer not null unique check (legacy_user_id > 0),
  linked_by_auth_user_id uuid not null references auth.users(id) on delete restrict,
  link_method text not null default 'dual_session_verified'
    check (link_method = 'dual_session_verified'),
  link_reason text not null check (char_length(btrim(link_reason)) between 5 and 1000),
  linked_at timestamptz not null default now()
);

create index if not exists legacy_identity_links_legacy_user_idx
  on private.legacy_identity_links(legacy_user_id);

create table if not exists private.legacy_identity_link_events (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users(id) on delete restrict,
  legacy_user_id integer not null check (legacy_user_id > 0),
  actor_auth_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(btrim(action)) between 2 and 100),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  created_at timestamptz not null default now()
);

alter table private.legacy_identity_links enable row level security;
alter table private.legacy_identity_link_events enable row level security;
revoke all on table private.legacy_identity_links, private.legacy_identity_link_events
  from public, anon, authenticated, service_role;

create or replace function private.reject_legacy_identity_link_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Legacy identity links and their audit events are immutable';
end;
$function$;
revoke all on function private.reject_legacy_identity_link_mutation() from public, anon, authenticated, service_role;

drop trigger if exists legacy_identity_links_no_mutation on private.legacy_identity_links;
create trigger legacy_identity_links_no_mutation
before update or delete on private.legacy_identity_links
for each row execute function private.reject_legacy_identity_link_mutation();

drop trigger if exists legacy_identity_link_events_no_mutation on private.legacy_identity_link_events;
create trigger legacy_identity_link_events_no_mutation
before update or delete on private.legacy_identity_link_events
for each row execute function private.reject_legacy_identity_link_mutation();

create or replace function private.create_lokli_legacy_identity_link(
  p_auth_user_id uuid,
  p_legacy_user_id integer,
  p_actor_auth_user_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_app_metadata jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Server service role required' using errcode = '42501';
  end if;
  if p_auth_user_id is null or p_actor_auth_user_id is null
    or p_actor_auth_user_id <> p_auth_user_id
    or p_legacy_user_id is null or p_legacy_user_id <= 0
    or p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000
  then
    raise exception 'Invalid identity link request' using errcode = '22023';
  end if;

  select u.raw_app_meta_data into v_app_metadata
  from auth.users u where u.id = p_auth_user_id;
  if not found then
    raise exception 'Supabase account not found' using errcode = 'P0002';
  end if;
  if coalesce(v_app_metadata ->> 'lokli_identity_type','') = 'company_staff' then
    raise exception 'Company staff identities cannot be linked to participant accounts' using errcode = '42501';
  end if;
  if exists(select 1 from private.legacy_identity_links l where l.auth_user_id=p_auth_user_id or l.legacy_user_id=p_legacy_user_id) then
    raise exception 'This Supabase or legacy account is already linked' using errcode = '23505';
  end if;

  insert into private.legacy_identity_links(
    auth_user_id,legacy_user_id,linked_by_auth_user_id,link_method,link_reason
  ) values (
    p_auth_user_id,p_legacy_user_id,p_actor_auth_user_id,'dual_session_verified',btrim(p_reason)
  );

  insert into private.legacy_identity_link_events(
    auth_user_id,legacy_user_id,actor_auth_user_id,action,reason
  ) values (
    p_auth_user_id,p_legacy_user_id,p_actor_auth_user_id,'identity.linked',btrim(p_reason)
  );

  return jsonb_build_object(
    'auth_user_id',p_auth_user_id,
    'legacy_user_id',p_legacy_user_id,
    'link_method','dual_session_verified'
  );
end;
$function$;
revoke all on function private.create_lokli_legacy_identity_link(uuid,integer,uuid,text)
  from public, anon, authenticated, service_role;

create or replace function public.get_lokli_legacy_identity_link()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'legacy_user_id',l.legacy_user_id,
    'link_method',l.link_method,
    'linked_at',l.linked_at
  )
  from private.legacy_identity_links l
  where l.auth_user_id=(select auth.uid());
$function$;

create or replace function public.link_lokli_legacy_identity(
  p_auth_user_id uuid,
  p_legacy_user_id integer,
  p_actor_auth_user_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Server service role required' using errcode = '42501';
  end if;
  return private.create_lokli_legacy_identity_link(
    p_auth_user_id,p_legacy_user_id,p_actor_auth_user_id,p_reason
  );
end;
$function$;

revoke all on function public.get_lokli_legacy_identity_link() from public, anon;
revoke all on function public.link_lokli_legacy_identity(uuid,integer,uuid,text) from public, anon, authenticated;
grant execute on function public.get_lokli_legacy_identity_link() to authenticated;
grant execute on function public.link_lokli_legacy_identity(uuid,integer,uuid,text) to service_role;

comment on table private.legacy_identity_links is
  'Immutable one-to-one mapping created only after the server verifies simultaneous legacy and Supabase sessions. Never populated by email or phone matching.';
comment on table private.legacy_identity_link_events is
  'Append-only audit trail for explicit legacy-to-Supabase identity linking.';
