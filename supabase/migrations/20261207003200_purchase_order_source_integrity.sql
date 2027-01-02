begin;
alter table public.purchase_orders
  drop constraint if exists purchase_orders_source_integrity_check;
alter table public.purchase_orders
  add constraint purchase_orders_source_integrity_check check (
    (order_source='supplier_group_buy' and booking_id is not null and campaign_id is not null)
    or
    (order_source='manual_reorder' and booking_id is null and campaign_id is null
      and created_by is not null and expected_delivery_date is not null and idempotency_key is not null)
  );
commit;