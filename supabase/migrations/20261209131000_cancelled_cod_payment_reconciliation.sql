-- Reconcile unpaid COD payment state when an unbilled store order is cancelled or rejected.
-- A checkout group can contain multiple store orders, so its payment status is aggregated
-- across child orders rather than copied from the order that changed.

alter table public.store_orders
  drop constraint if exists store_orders_payment_status_check;
alter table public.store_orders
  add constraint store_orders_payment_status_check
  check (payment_status in (
    'pending','authorized','paid','partially_refunded','refunded','failed','cod_due','cancelled'
  ));

alter table public.checkout_groups
  drop constraint if exists checkout_groups_payment_status_check;
alter table public.checkout_groups
  add constraint checkout_groups_payment_status_check
  check (payment_status in (
    'pending','authorized','paid','partially_refunded','refunded','failed','cod_due','cancelled'
  ));

create or replace function private.sync_lokli_checkout_group_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_group_id uuid := new.checkout_group_id;
begin
  -- Cancel only unpaid/uncollected payment states. Paid or authorised payments
  -- remain visible for the existing refund/void workflow.
  if new.status in ('rejected','cancelled')
     and new.billing_status = 'not_billed'
     and new.payment_status in ('cod_due','pending','failed') then
    update public.store_orders
    set payment_status = 'cancelled',
        updated_at = pg_catalog.now()
    where id = new.id
      and payment_status in ('cod_due','pending','failed');
  end if;

  -- Aggregate the child orders. A cancelled COD child must not keep the
  -- checkout marked as COD due, but another active COD child still must.
  update public.checkout_groups cg
  set status = case
      when not exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id
          and so.status not in ('delivered','rejected','cancelled')
      ) then
        case when exists (
          select 1 from public.store_orders so
          where so.checkout_group_id = v_group_id and so.status = 'delivered'
        ) then 'completed' else 'cancelled' end
      when exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id and so.status in ('rejected','cancelled')
      ) then 'partially_cancelled'
      else 'placed'
    end,
    payment_status = case
      when not exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id
          and so.payment_status <> 'cancelled'
      ) then 'cancelled'
      when exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id and so.payment_status = 'cod_due'
      ) then 'cod_due'
      when exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id
          and so.payment_status in ('pending','authorized','failed')
      ) then 'pending'
      when not exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id and so.payment_status <> 'refunded'
      ) then 'refunded'
      when exists (
        select 1 from public.store_orders so
        where so.checkout_group_id = v_group_id
          and so.payment_status in ('partially_refunded','refunded')
      ) then 'partially_refunded'
      else 'paid'
    end,
    item_subtotal_paise = x.subtotal,
    discount_total_paise = x.discount,
    tax_total_paise = x.tax,
    delivery_total_paise = x.delivery,
    grand_total_paise = greatest(0,x.subtotal-x.discount+x.delivery),
    updated_at = pg_catalog.now()
  from (
    select
      coalesce(sum(so.item_subtotal_paise),0)::bigint as subtotal,
      coalesce(sum(so.discount_total_paise),0)::bigint as discount,
      coalesce(sum(so.tax_total_paise),0)::bigint as tax,
      coalesce(sum(so.delivery_fee_paise),0)::bigint as delivery
    from public.store_orders so
    where so.checkout_group_id = v_group_id
      and so.status not in ('rejected','cancelled')
  ) x
  where cg.id = v_group_id;

  return new;
end;
$function$;

-- Repair any previously cancelled/rejected unbilled COD orders, then refresh
-- their checkout-level payment summary without changing collected payments.
update public.store_orders
set payment_status = 'cancelled',
    updated_at = pg_catalog.now()
where status in ('rejected','cancelled')
  and billing_status = 'not_billed'
  and payment_status in ('cod_due','pending','failed');

update public.checkout_groups cg
set payment_status = case
  when not exists (
    select 1 from public.store_orders so
    where so.checkout_group_id = cg.id and so.payment_status <> 'cancelled'
  ) then 'cancelled'
  when exists (
    select 1 from public.store_orders so
    where so.checkout_group_id = cg.id and so.payment_status = 'cod_due'
  ) then 'cod_due'
  when exists (
    select 1 from public.store_orders so
    where so.checkout_group_id = cg.id
      and so.payment_status in ('pending','authorized','failed')
  ) then 'pending'
  when not exists (
    select 1 from public.store_orders so
    where so.checkout_group_id = cg.id and so.payment_status <> 'refunded'
  ) then 'refunded'
  when exists (
    select 1 from public.store_orders so
    where so.checkout_group_id = cg.id
      and so.payment_status in ('partially_refunded','refunded')
  ) then 'partially_refunded'
  else 'paid'
end,
updated_at = pg_catalog.now()
where exists (
  select 1 from public.store_orders so where so.checkout_group_id = cg.id
);

comment on constraint store_orders_payment_status_check on public.store_orders is
'Includes cancelled for unpaid/uncollected orders that were cancelled or rejected before billing.';
comment on constraint checkout_groups_payment_status_check on public.checkout_groups is
'Aggregated payment state; cancelled means every child order has no outstanding collection or captured payment.';
