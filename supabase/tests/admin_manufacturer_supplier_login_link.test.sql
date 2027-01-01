begin;
select plan(7);
select has_function('public','admin_attach_lokli_manufacturer_login',array['uuid','uuid','text'],'manufacturer login attach RPC exists');
select ok(not has_function_privilege('anon','public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)','EXECUTE'),'anon cannot execute manufacturer login attach RPC');
select ok(has_function_privilege('authenticated','public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)','EXECUTE'),'authenticated can call guarded manufacturer login RPC');
select ok(
  position('staff_role=''super_admin''' in regexp_replace(lower(pg_get_functiondef('public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure)), '[[:space:]]+', '', 'g')) > 0,
  'RPC requires active Super Admin'
);
select ok(position('private.manufacturer_profiles' in pg_get_functiondef('public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure))>0,'RPC validates manufacturer profile');
select ok(position('company_admin.manufacturer.login_created' in pg_get_functiondef('public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure))>0,'RPC writes Admin audit event');
select ok(position('^[A-Z0-9._-]{4,32}$' in pg_get_functiondef('public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure))>0,'manufacturer login attach RPC accepts the 4–32 character Login ID contract');
select * from finish();
rollback;
