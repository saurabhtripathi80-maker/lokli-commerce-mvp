begin;
select plan(7);
select has_function('public','get_lokli_company_admin_supplier_relationships',array['uuid'],'Supplier-retailer relationship detail RPC exists');
select has_function('public','admin_manage_lokli_supplier_relationship',array['uuid','boolean','boolean','text'],'Supplier-retailer relationship management RPC exists');
select ok(not has_function_privilege('anon','public.get_lokli_company_admin_supplier_relationships(uuid)','EXECUTE'),'Anonymous users cannot read supplier-retailer relationships');
select ok(not has_function_privilege('anon','public.admin_manage_lokli_supplier_relationship(uuid,boolean,boolean,text)','EXECUTE'),'Anonymous users cannot manage supplier-retailer relationships');
select ok(position('platform.supplier.manage' in pg_get_functiondef('public.admin_manage_lokli_supplier_relationship(uuid,boolean,boolean,text)'::regprocedure))>0,'Relationship changes require supplier management permission');
select ok(position('company_admin_audit_events' in pg_get_functiondef('public.admin_manage_lokli_supplier_relationship(uuid,boolean,boolean,text)'::regprocedure))>0,'Relationship changes are audit logged');
select ok(
  not exists(select 1 from pg_policies where schemaname='public' and tablename='retailer_supplier_relationships' and policyname='retailer_supplier_relationships_member_write')
  and not has_table_privilege('authenticated','public.retailer_supplier_relationships','INSERT')
  and not has_table_privilege('authenticated','public.retailer_supplier_relationships','UPDATE'),
  'Direct relationship writes are disabled; changes use validated permission-checked RPCs'
);
select * from finish();
rollback;
