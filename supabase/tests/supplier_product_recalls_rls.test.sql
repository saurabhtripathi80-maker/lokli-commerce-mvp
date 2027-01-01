begin;
select plan(4);
select ok(
  (select relrowsecurity from pg_class where oid='public.supplier_product_recalls'::regclass),
  'supplier product recalls keep row level security enabled'
);
select ok(
  not has_table_privilege('anon','public.supplier_product_recalls','select'),
  'anonymous users cannot read supplier product recalls'
);
select ok(
  has_table_privilege('authenticated','public.supplier_product_recalls','select'),
  'authenticated users read through the party-scoped RLS policy'
);
select ok(
  exists (
    select 1
    from pg_policy pol
    join pg_class rel on rel.oid=pol.polrelid
    join pg_namespace ns on ns.oid=rel.relnamespace
    where ns.nspname='public'
      and rel.relname='supplier_product_recalls'
      and pol.polname='supplier_product_recalls_party_read'
      and position(
        'affected_lot.recall_id = supplier_product_recalls.id'
        in coalesce(pg_get_expr(pol.polqual,pol.polrelid),'')
      ) > 0
  ),
  'retailer visibility is correlated to the parent recall id'
);
select * from finish();
rollback;
