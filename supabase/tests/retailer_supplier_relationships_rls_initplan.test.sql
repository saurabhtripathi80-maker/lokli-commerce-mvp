begin;
select plan(4);

select ok(
  to_regclass('public.retailer_supplier_relationships') is null
  or exists (
    select 1
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'retailer_supplier_relationships'
      and p.polname = 'retailer_supplier_relationships_member_read'
      and p.polcmd = 'r'
      and pg_get_expr(p.polqual, p.polrelid) like '%( SELECT auth.uid() AS uid%'
  ),
  'relationship member-read RLS uses statement initplans for auth.uid()'
);

select ok(
  to_regclass('public.retailer_supplier_relationships') is null
  or exists (
    select 1
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'retailer_supplier_relationships'
      and p.polname = 'retailer_supplier_relationships_member_read'
      and pg_get_expr(p.polqual, p.polrelid) like '%buyer_organization_id%'
      and pg_get_expr(p.polqual, p.polrelid) like '%supplier_organization_id%'
      and pg_get_expr(p.polqual, p.polrelid) like '%owner%'
      and pg_get_expr(p.polqual, p.polrelid) like '%admin%'
      and pg_get_expr(p.polqual, p.polrelid) like '%manager%'
      and pg_get_expr(p.polqual, p.polrelid) like '%platform.read%'
  ),
  'member-read policy preserves buyer, supplier and platform-reader membership restrictions'
);

select ok(
  not exists (
    select 1
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'retailer_supplier_relationships'
      and p.polcmd in ('*', 'a', 'w')
  )
  and not has_table_privilege('authenticated', 'public.retailer_supplier_relationships', 'INSERT')
  and not has_table_privilege('authenticated', 'public.retailer_supplier_relationships', 'UPDATE'),
  'authenticated users cannot directly create or rewrite supplier relationships'
);

select ok(
  to_regprocedure('public.save_lokli_retailer_supplier_relationship(uuid,uuid,text,text,text,text,integer,text,boolean,boolean)') is not null
  and has_function_privilege('authenticated', 'public.save_lokli_retailer_supplier_relationship(uuid,uuid,text,text,text,text,integer,text,boolean,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.save_lokli_retailer_supplier_relationship(uuid,uuid,text,text,text,text,integer,text,boolean,boolean)', 'EXECUTE')
  and position('private.has_store_permission' in pg_get_functiondef('public.save_lokli_retailer_supplier_relationship(uuid,uuid,text,text,text,text,integer,text,boolean,boolean)'::regprocedure)) > 0,
  'retailer relationship writes remain available through the authenticated store-permission-checked RPC'
);

select * from finish();
rollback;
