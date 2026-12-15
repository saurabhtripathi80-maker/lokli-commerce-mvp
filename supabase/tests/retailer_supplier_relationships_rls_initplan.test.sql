begin;
select plan(2);

select ok(
  exists (
    select 1
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'retailer_supplier_relationships'
      and p.polname = 'retailer_supplier_relationships_select'
      and p.polcmd = 'r'
      and pg_get_expr(p.polqual, p.polrelid) like '%( SELECT auth.uid() AS uid%'
  ),
  'retailer supplier relationship RLS evaluates auth.uid through a statement initplan'
);

select ok(
  exists (
    select 1
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'retailer_supplier_relationships'
      and p.polname = 'retailer_supplier_relationships_select'
      and pg_get_expr(p.polqual, p.polrelid) like '%organization_memberships%'
      and pg_get_expr(p.polqual, p.polrelid) like '%buyer_organization_id%'
      and pg_get_expr(p.polqual, p.polrelid) like '%owner%'
      and pg_get_expr(p.polqual, p.polrelid) like '%manager%'
  ),
  'retailer supplier relationship membership and role restrictions remain intact'
);

select * from finish();
rollback;
