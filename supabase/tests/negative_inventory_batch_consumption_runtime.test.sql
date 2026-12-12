begin;

select plan(16);

-- Isolated fixtures: all rows are rolled back at the end of this test.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at
) values (
  'a1200000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'batch-runtime-test@lokli.invalid', '',
  now(), now(), now()
);

insert into public.organizations (id, name, organization_type, status, created_by)
values (
  'a1200000-0000-4000-8000-000000000002',
  'Lokli batch runtime test', 'retailer', 'active',
  'a1200000-0000-4000-8000-000000000001'
);

insert into public.stores (id, organization_id, name, status, created_by)
values (
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000002',
  'Lokli batch runtime test store', 'active',
  'a1200000-0000-4000-8000-000000000001'
);

insert into public.products (id, title, status)
values ('a1200000-0000-4000-8000-000000000004', 'Batch runtime test product', 'active');

insert into public.product_skus (id, product_id, sku_code, status)
values
  ('a1200000-0000-4000-8000-000000000011', 'a1200000-0000-4000-8000-000000000004', 'BATCH-RT-DAMAGE', 'active'),
  ('a1200000-0000-4000-8000-000000000012', 'a1200000-0000-4000-8000-000000000004', 'BATCH-RT-EXPIRY', 'active'),
  ('a1200000-0000-4000-8000-000000000013', 'a1200000-0000-4000-8000-000000000004', 'BATCH-RT-SALE', 'active'),
  ('a1200000-0000-4000-8000-000000000014', 'a1200000-0000-4000-8000-000000000004', 'BATCH-RT-SHORT', 'active'),
  ('a1200000-0000-4000-8000-000000000015', 'a1200000-0000-4000-8000-000000000004', 'BATCH-RT-ADJUST', 'active');

insert into public.store_inventory (store_id, sku_id, on_hand_quantity, reserved_quantity, reorder_level)
values
  ('a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000011', 4, 0, 0),
  ('a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000012', 3, 0, 0),
  ('a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000013', 3, 0, 0),
  ('a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000014', 1, 0, 0),
  ('a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000015', 2, 0, 0);

-- Damage consumes FIFO across lots and preserves unknown cost as NULL.
insert into public.inventory_batches (
  id, store_id, sku_id, batch_number, expires_on, quantity_received,
  remaining_quantity, created_at, unit_cost_paise
) values
  ('a1200000-0000-4000-8000-000000000021', 'a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000011', 'DAMAGE-LOT-1', current_date + 10, 2, 2, now() - interval '2 days', 125),
  ('a1200000-0000-4000-8000-000000000022', 'a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000011', 'DAMAGE-LOT-2', current_date + 20, 2, 2, now() - interval '1 day', null);

insert into public.inventory_movements (
  id, store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta, created_by, note
) values (
  'a1200000-0000-4000-8000-000000000031',
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000011',
  'damage', 3, -3, 0, 'a1200000-0000-4000-8000-000000000001',
  'Runtime test: damage across two lots'
);

select is(
  (select count(*)::int from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000031'),
  2, 'damage records one consumption row per depleted lot'
);
select is(
  (select sum(quantity) from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000031'),
  3::numeric, 'damage ledger quantity equals physical movement quantity'
);
select is(
  (select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000021'),
  0::numeric, 'FIFO consumes the earliest-expiring lot first'
);
select is(
  (select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000022'),
  1::numeric, 'FIFO takes only the remaining required quantity from the next lot'
);
select is(
  (select unit_cost_paise from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000031' and batch_id = 'a1200000-0000-4000-8000-000000000021'),
  125::bigint, 'known batch unit cost is preserved'
);
select is(
  (select cost_total_paise from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000031' and batch_id = 'a1200000-0000-4000-8000-000000000021'),
  250::bigint, 'known batch extended cost is calculated'
);
select ok(
  (select unit_cost_paise is null and cost_total_paise is null from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000031' and batch_id = 'a1200000-0000-4000-8000-000000000022'),
  'unknown acquisition cost remains NULL, not zero'
);
select is(
  (select batch_untracked_quantity from public.inventory_movements where id = 'a1200000-0000-4000-8000-000000000031'),
  0::numeric, 'successful damage movement has no untracked remainder'
);

-- Expiry movements may consume expired lots only.
insert into public.inventory_batches (
  id, store_id, sku_id, batch_number, expires_on, quantity_received, remaining_quantity
) values
  ('a1200000-0000-4000-8000-000000000023', 'a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000012', 'EXPIRY-OLD', current_date - 1, 1, 1),
  ('a1200000-0000-4000-8000-000000000024', 'a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000012', 'EXPIRY-VALID', current_date + 30, 2, 2);

insert into public.inventory_movements (
  id, store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta, created_by, note
) values (
  'a1200000-0000-4000-8000-000000000032',
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000012',
  'expiry', 1, -1, 0, 'a1200000-0000-4000-8000-000000000001',
  'Runtime test: expired lot write-off'
);

select is((select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000023'), 0::numeric, 'expiry consumes expired batch');
select is((select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000024'), 2::numeric, 'expiry leaves valid batch untouched');

-- Sale must skip expired lots and consume valid stock.
insert into public.inventory_batches (
  id, store_id, sku_id, batch_number, expires_on, quantity_received, remaining_quantity
) values
  ('a1200000-0000-4000-8000-000000000025', 'a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000013', 'SALE-EXPIRED', current_date - 1, 1, 1),
  ('a1200000-0000-4000-8000-000000000026', 'a1200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000013', 'SALE-VALID', current_date + 30, 2, 2);

insert into public.inventory_movements (
  id, store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta, created_by, note
) values (
  'a1200000-0000-4000-8000-000000000033',
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000013',
  'sale', 1, -1, 0, 'a1200000-0000-4000-8000-000000000001',
  'Runtime test: sale excludes expired stock'
);

select is((select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000025'), 1::numeric, 'sale never consumes expired lot');
select is((select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000026'), 1::numeric, 'sale consumes eligible valid lot');

-- Negative adjustment is also batch-backed.
insert into public.inventory_batches (
  id, store_id, sku_id, batch_number, quantity_received, remaining_quantity
) values (
  'a1200000-0000-4000-8000-000000000027',
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000015',
  'ADJUST-LOT', 2, 2
);

insert into public.inventory_movements (
  id, store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta, created_by, note
) values (
  'a1200000-0000-4000-8000-000000000035',
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000015',
  'adjustment', -1, -1, 0, 'a1200000-0000-4000-8000-000000000001',
  'Runtime test: negative physical count adjustment'
);

select is((select sum(quantity) from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000035'), 1::numeric, 'negative adjustment records batch consumption');

-- Insufficient batch coverage must roll back the movement and all batch effects.
insert into public.inventory_batches (
  id, store_id, sku_id, batch_number, quantity_received, remaining_quantity
) values (
  'a1200000-0000-4000-8000-000000000028',
  'a1200000-0000-4000-8000-000000000003',
  'a1200000-0000-4000-8000-000000000014',
  'SHORT-LOT', 1, 1
);

do $$
begin
  begin
    insert into public.inventory_movements (
      id, store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta, created_by, note
    ) values (
      'a1200000-0000-4000-8000-000000000034',
      'a1200000-0000-4000-8000-000000000003',
      'a1200000-0000-4000-8000-000000000014',
      'damage', 2, -2, 0, 'a1200000-0000-4000-8000-000000000001',
      'Runtime test: insufficient batch coverage'
    );
  exception when check_violation then
    null;
  end;
end;
$$;

select ok(not exists (select 1 from public.inventory_movements where id = 'a1200000-0000-4000-8000-000000000034'), 'insufficient batch coverage rejects and rolls back movement');
select is((select remaining_quantity from public.inventory_batches where id = 'a1200000-0000-4000-8000-000000000028'), 1::numeric, 'failed movement rolls back batch decrement');
select is((select count(*)::int from public.inventory_batch_consumptions where movement_id = 'a1200000-0000-4000-8000-000000000034'), 0, 'failed movement leaves no consumption ledger rows');

select * from finish();
rollback;
