-- Lokli identity baseline.
-- This captures the pre-existing identity schema so a fresh local Supabase
-- database can replay the repository's migration history from zero.
-- On environments where these objects already exist, this migration is a no-op.

do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'app_role'
  ) then
    create type public.app_role as enum (
      'customer',
      'retailer',
      'delivery_person',
      'admin'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'account_status'
  ) then
    create type public.account_status as enum (
      'active',
      'pending',
      'suspended'
    );
  end if;
end
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  avatar_path text,
  role public.app_role not null default 'customer',
  account_status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Lokli user profile linked 1:1 to auth.users. Role and account status are controlled by trusted server/admin workflows.';
