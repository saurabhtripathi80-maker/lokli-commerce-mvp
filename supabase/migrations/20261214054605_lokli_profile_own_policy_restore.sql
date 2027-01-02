-- Restore the profile self-service policies after the earlier policy deduplication.
-- Keep profile role and account status server-controlled; users may only edit basic fields.

alter table public.profiles enable row level security;

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists profile_select_own on public.profiles;
drop policy if exists profile_update_own on public.profiles;

create policy profile_select_own
on public.profiles
for select
to authenticated
using (id = (select auth.uid()));

create policy profile_update_own
on public.profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- Reset table-level access, then grant only the intended self-service operations.
revoke all on table public.profiles from anon, authenticated, public;
revoke update (role, account_status) on table public.profiles from authenticated;

grant select on table public.profiles to authenticated;
grant update (full_name, phone, avatar_path, updated_at)
on table public.profiles
to authenticated;

comment on table public.profiles is
'Lokli user profile linked 1:1 to auth.users. Role and account_status are server/admin controlled; users may update only their own basic profile fields.';
