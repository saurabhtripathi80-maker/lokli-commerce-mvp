-- Lokli Supabase Auth foundation
-- Supabase Auth is the identity provider. New signups always start as customers;
-- privileged roles and account status are assigned only by trusted server/admin workflows.

alter type public.app_role add value if not exists 'supplier';

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, role, account_status)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', '')
    ),
    new.phone,
    'customer',
    'active'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_lokli on auth.users;
create trigger on_auth_user_created_lokli
after insert on auth.users
for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
on public.profiles
for select
to authenticated
using (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
on public.profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

revoke all on table public.profiles from anon;
revoke insert, delete, truncate, references, trigger on table public.profiles from authenticated;
revoke update on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone, avatar_path, updated_at) on table public.profiles to authenticated;

comment on table public.profiles is
'Lokli user profile linked 1:1 to auth.users. Role and account_status are server/admin controlled; users may update only their own basic profile fields.';
