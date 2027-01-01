begin;
select plan(2);

select is(
  (select count(*)::integer
   from pg_policies
   where schemaname = 'public'
     and tablename = 'retailer_supplier_relationships'
     and policyname in ('retailer_supplier_relationships_member_read', 'retailer_supplier_relationships_select')),
  1,
  'retailer-supplier relationship reads retain exactly one equivalent participant policy'
);

select ok(
  exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'retailer_supplier_relationships'
      and policyname = 'retailer_supplier_relationships_member_read'
      and roles = '{authenticated}'
      and cmd = 'SELECT'
      and qual like '%buyer_organization_id%'
      and qual like '%supplier_organization_id%'
      and qual like '%platform.read%'
  ),
  'remaining relationship read policy preserves retailer, supplier and platform-reader access'
);

select * from finish();
rollback;
