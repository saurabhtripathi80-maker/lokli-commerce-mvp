begin;
select plan(4);
select ok(position('pending' in lower(pg_get_functiondef('private.is_lokli_org_member(uuid,text)'::regprocedure)))>0
 and position('lokli_supplier_test_mode_enabled' in pg_get_functiondef('private.is_lokli_org_member(uuid,text)'::regprocedure))>0,
 'supplier membership helper permits pending suppliers only in test mode');
select ok(position('private.is_lokli_org_member' in pg_get_functiondef('private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))>0
 and position('pending' in pg_get_functiondef('private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))=0,
 'supplier campaign uses the test-mode-aware membership helper without an Admin approval gate');
select ok(position('pending' in lower(pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)))>0 and position('lokli_supplier_test_mode_enabled' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure))>0,
 'Admin can issue supplier login for pending supplier in test mode');
select ok(not has_function_privilege('anon','public.admin_attach_lokli_supplier_login(uuid,uuid,text)','EXECUTE')
 and has_function_privilege('authenticated','public.admin_attach_lokli_supplier_login(uuid,uuid,text)','EXECUTE'),
 'supplier login RPC remains authenticated and anonymous execution is revoked');
select * from finish();
rollback;
