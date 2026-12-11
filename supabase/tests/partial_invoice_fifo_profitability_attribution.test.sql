begin;

select plan(12);

select ok(
  position('''pos_sale'', v_sale_id' in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'each new partial-bill fulfilment movement is linked to its exact POS sale'
);

select ok(
  position('''store_order'', v_order.id' in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)) = 0,
  'partial-bill RPC no longer writes shared store-order movement references'
);

select ok(
  position('im.reference_id=ps.id' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0
  and position('im.movement_type in (''sale'',''fulfilment'')' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0,
  'profitability report matches new exact POS-sale movement references'
);

select ok(
  position('im.note = ''Partial POS bill '' || ps.sale_number || '' consumed reserved stock''' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0,
  'legacy partial-bill movements are attributed by exact sale number'
);

select ok(
  position('not exists (' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0
  and position('other_sale.id<>ps.id' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0,
  'legacy non-partial order movements are not reused across multiple completed invoices'
);

select ok(
  position('known_quantity=quantity then known_cost_paise' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0,
  'gross profit includes COGS only when known consumed quantity exactly matches sold quantity'
);

select ok(
  position('coalesce(mc.known_quantity,0) > sg.quantity' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0
  and position('overconsumed_units' in pg_get_functiondef('public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure)) > 0,
  'over-consumption is exposed as an explicit reconciliation exception'
);

select ok(
  has_function_privilege('authenticated','public.get_lokli_store_profitability_report(uuid,date,date)','EXECUTE'),
  'authenticated report access remains available subject to in-function store authorization'
);

select ok(
  has_function_privilege('authenticated','public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)','EXECUTE'),
  'authenticated partial-bill RPC access remains available'
);

with sales(sale_id, sale_number, order_id, sku_id) as (
  values
    ('10000000-0000-0000-0000-000000000001'::uuid,'LKPOS-A','20000000-0000-0000-0000-000000000001'::uuid,'30000000-0000-0000-0000-000000000001'::uuid),
    ('10000000-0000-0000-0000-000000000002'::uuid,'LKPOS-B','20000000-0000-0000-0000-000000000001'::uuid,'30000000-0000-0000-0000-000000000001'::uuid)
), movements(movement_id, ref_type, ref_id, movement_type, note, sku_id, qty) as (
  values
    ('40000000-0000-0000-0000-000000000001'::uuid,'store_order','20000000-0000-0000-0000-000000000001'::uuid,'fulfilment','Partial POS bill LKPOS-A consumed reserved stock','30000000-0000-0000-0000-000000000001'::uuid,2::numeric),
    ('40000000-0000-0000-0000-000000000002'::uuid,'store_order','20000000-0000-0000-0000-000000000001'::uuid,'fulfilment','Partial POS bill LKPOS-B consumed reserved stock','30000000-0000-0000-0000-000000000001'::uuid,3::numeric)
), matches as (
  select s.sale_id, m.movement_id
  from sales s join movements m on m.sku_id=s.sku_id
   and (
     (m.ref_type='pos_sale' and m.ref_id=s.sale_id and m.movement_type in ('sale','fulfilment'))
     or (
       m.ref_type='store_order' and m.ref_id=s.order_id and m.movement_type='fulfilment'
       and (
         m.note='Partial POS bill ' || s.sale_number || ' consumed reserved stock'
         or (
           coalesce(m.note,'') not like 'Partial POS bill % consumed reserved stock'
           and not exists (select 1 from sales s2 where s2.order_id=s.order_id and s2.sale_id<>s.sale_id)
         )
       )
     )
   )
)
select is((select count(*)::integer from matches),2,'two partial invoice movements match exactly once each, not once per invoice');

with item_costs(quantity, known_quantity, known_cost_paise) as (
  values (3::numeric, 4::numeric, 400::bigint)
)
select is(
  (select case when known_quantity=quantity then known_cost_paise else 0::bigint end from item_costs),
  0::bigint,
  'over-consumed line contributes no trusted COGS'
);

with item_costs(quantity, known_quantity) as (
  values (3::numeric, 4::numeric)
)
select is(
  (select greatest(known_quantity-quantity,0)::numeric(14,3) from item_costs),
  1::numeric(14,3),
  'over-consumed units are exposed separately for reconciliation'
);

select * from finish();
rollback;
