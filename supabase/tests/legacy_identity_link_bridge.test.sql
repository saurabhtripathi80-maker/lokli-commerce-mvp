begin;
select plan(15);

select ok(
  exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname='legacy_identity_links' and c.relrowsecurity),
  'legacy identity link registry is private and RLS-enabled'
);
select ok(
  exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname='legacy_identity_link_events' and c.relrowsecurity),
  'legacy identity link audit events are private and RLS-enabled'
);
select ok(
  not has_table_privilege('anon','private.legacy_identity_links','SELECT')
  and not has_table_privilege('authenticated','private.legacy_identity_links','SELECT')
  and not has_table_privilege('service_role','private.legacy_identity_links','SELECT')
  and not has_table_privilege('service_role','private.legacy_identity_links','INSERT')
  and not has_table_privilege('service_role','private.legacy_identity_links','UPDATE'),
  'browser and service roles cannot access or directly mutate the identity link registry'
);
select ok(
  not has_table_privilege('anon','private.legacy_identity_link_events','SELECT')
  and not has_table_privilege('authenticated','private.legacy_identity_link_events','SELECT')
  and not has_table_privilege('service_role','private.legacy_identity_link_events','INSERT')
  and not has_table_privilege('service_role','private.legacy_identity_link_events','UPDATE'),
  'identity link audit events have no direct API-role access'
);
select ok(
  has_function_privilege('authenticated','public.get_lokli_legacy_identity_link()','EXECUTE')
  and not has_function_privilege('anon','public.get_lokli_legacy_identity_link()','EXECUTE'),
  'self-only identity link lookup is authenticated-only'
);
select ok(
  has_function_privilege('service_role','public.link_lokli_legacy_identity(uuid,integer,uuid,text)','EXECUTE')
  and not has_function_privilege('anon','public.link_lokli_legacy_identity(uuid,integer,uuid,text)','EXECUTE')
  and not has_function_privilege('authenticated','public.link_lokli_legacy_identity(uuid,integer,uuid,text)','EXECUTE'),
  'identity link creation wrapper is service-role-only'
);
select ok(
  not has_function_privilege('authenticated','private.create_lokli_legacy_identity_link(uuid,integer,uuid,text)','EXECUTE'),
  'private identity link creator is not directly executable by authenticated users'
);
select ok(
  position('auth.uid' in lower(pg_get_functiondef('public.get_lokli_legacy_identity_link()'::regprocedure)))>0
  and position('p_auth_user_id' in lower(pg_get_functiondef('public.get_lokli_legacy_identity_link()'::regprocedure)))=0,
  'self-only link lookup does not accept a caller-selected Supabase UUID'
);
select ok(
  exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='private' and c.relname='legacy_identity_links' and t.tgname='legacy_identity_links_no_mutation' and not t.tgisinternal)
  and exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='private' and c.relname='legacy_identity_link_events' and t.tgname='legacy_identity_link_events_no_mutation' and not t.tgisinternal),
  'identity links and their audit events reject updates and deletes'
);

insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data)
values
 ('66666666-6666-4666-8666-666666666666','authenticated','authenticated','legacy-link-user@example.test','','{}','{}'),
 ('77777777-7777-4777-8777-777777777777','authenticated','authenticated','legacy-link-outsider@example.test','','{}','{}'),
 ('88888888-8888-4888-8888-888888888888','authenticated','authenticated','legacy-link-company@example.test','','{"lokli_identity_type":"company_staff"}','{}');

select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select ok(public.get_lokli_legacy_identity_link() is null,'new Supabase identity has no implicit legacy mapping');

select set_config('request.jwt.claim.role','service_role',true);
select public.link_lokli_legacy_identity(
  '66666666-6666-4666-8666-666666666666',12345,
  '66666666-6666-4666-8666-666666666666',
  'Both verified sessions were confirmed by the account owner.'
);

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select is(
  (public.get_lokli_legacy_identity_link() ->> 'legacy_user_id')::integer,
  12345,
  'verified identity owner can retrieve only their own legacy mapping'
);
select is(
  (select count(*)::integer from private.legacy_identity_link_events
   where auth_user_id='66666666-6666-4666-8666-666666666666' and legacy_user_id=12345 and action='identity.linked'),
  1,
  'successful identity link appends one audit event'
);

select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select ok(public.get_lokli_legacy_identity_link() is null,'unrelated Supabase identity cannot discover another user mapping');

select set_config('request.jwt.claim.role','service_role',true);
select throws_ok(
  $$select public.link_lokli_legacy_identity(
    '66666666-6666-4666-8666-666666666666',12346,
    '66666666-6666-4666-8666-666666666666',
    'Attempt duplicate identity link.'
  )$$,
  '23505','This Supabase or legacy account is already linked',
  'one Supabase identity cannot be linked to a second legacy user'
);
select throws_ok(
  $$select public.link_lokli_legacy_identity(
    '88888888-8888-4888-8888-888888888888',12347,
    '88888888-8888-4888-8888-888888888888',
    'Attempt company staff identity link.'
  )$$,
  '42501','Company staff identities cannot be linked to participant accounts',
  'company staff identity cannot be linked to a participant legacy account'
);

select * from finish();
rollback;
