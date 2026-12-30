begin;
select plan(4);
select ok(to_regprocedure('private.is_lokli_manufacturer_organization(uuid)') is not null,'manufacturer identity helper exists');
select ok(not has_function_privilege('anon','private.is_lokli_manufacturer_organization(uuid)','EXECUTE') and has_function_privilege('authenticated','private.is_lokli_manufacturer_organization(uuid)','EXECUTE'),'manufacturer identity helper is not anonymous');
select ok(position('is_lokli_manufacturer_organization' in pg_get_expr((select polqual from pg_policy where polname='supplier_warehouses_read_participants' and polrelid='public.supplier_warehouses'::regclass),'public.supplier_warehouses'::regclass))>0,'warehouse RLS uses the safe helper rather than direct private table access');
select ok(position('is_lokli_manufacturer_organization' in pg_get_expr((select polqual from pg_policy where polname='supplier_warehouse_stock_read_participants' and polrelid='public.supplier_warehouse_stock'::regclass),'public.supplier_warehouse_stock'::regclass))>0,'stock RLS uses the safe helper rather than direct private table access');
select * from finish();
rollback;
