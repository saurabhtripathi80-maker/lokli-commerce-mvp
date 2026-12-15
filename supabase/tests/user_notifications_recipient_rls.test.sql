-- Notification inbox access is recipient-scoped and read-only except for read_at.
-- This metadata-level regression test complements runtime browser checks.
begin;
select plan(8);

select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname='user_notifications' and c.relkind='r'),
  'user_notifications has row-level security enabled'
);

select ok(
  has_table_privilege('authenticated','public.user_notifications','SELECT'),
  'authenticated users can select notification rows subject to RLS'
);

select ok(
  not has_table_privilege('anon','public.user_notifications','SELECT'),
  'anonymous users cannot read notifications'
);

select ok(
  has_column_privilege('authenticated','public.user_notifications','read_at','UPDATE'),
  'authenticated users can update the read timestamp'
);

select ok(
  not has_column_privilege('authenticated','public.user_notifications','recipient_user_id','UPDATE'),
  'authenticated users cannot change notification ownership'
);

select ok(
  not has_column_privilege('authenticated','public.user_notifications','title','UPDATE'),
  'authenticated users cannot edit notification content'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='user_notifications'
      and cmd='SELECT' and roles @> array['authenticated']::name[]
      and qual like '%auth.uid%'
  ),
  'notification reads are scoped to the authenticated recipient'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='user_notifications'
      and cmd='UPDATE' and roles @> array['authenticated']::name[]
      and qual like '%auth.uid%' and with_check like '%auth.uid%'
  ),
  'notification read updates preserve recipient ownership'
);

select * from finish();
rollback;
