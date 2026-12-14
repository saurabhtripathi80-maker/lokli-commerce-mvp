begin;
select plan(6);

select ok(
  (select c.relrowsecurity
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'profiles'
     and c.relkind = 'r'),
  'profiles has row-level security enabled'
);

select ok(
  exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'profile_update_own'
      and cmd = 'UPDATE'
      and qual like '%auth.uid%'
      and with_check like '%auth.uid%'
  ),
  'profile update policy is scoped to the authenticated user own row'
);

select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE'),
  'authenticated users cannot update their own platform role'
);

select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'account_status', 'UPDATE'),
  'authenticated users cannot activate or suspend their own account'
);

select ok(
  has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE')
  and has_column_privilege('authenticated', 'public.profiles', 'phone', 'UPDATE')
  and has_column_privilege('authenticated', 'public.profiles', 'avatar_path', 'UPDATE'),
  'authenticated users retain update access to allowed basic profile fields'
);

select ok(
  not has_table_privilege('anon', 'public.profiles', 'UPDATE'),
  'anonymous users cannot update profile rows'
);

select * from finish();
rollback;
