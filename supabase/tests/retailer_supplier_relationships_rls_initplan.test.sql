begin;
select plan(2);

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
  'relationship RLS uses a statement initplan when the optional table is provisioned'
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
      and pg_get_expr(p.polqual, p.polrelid) like '%organization_memberships%'
      and pg_get_expr(p.polqual, p.polrelid) like '%buyer_organization_id%'
      and pg_get_expr(p.polqual, p.polrelid) like '%owner%'
      and pg_get_expr(p.polqual, p.polrelid) like '%manager%'
  ),
  'relationship RLS preserves membership and role restrictions when provisioned'
);

select * from finish();
rollback;
