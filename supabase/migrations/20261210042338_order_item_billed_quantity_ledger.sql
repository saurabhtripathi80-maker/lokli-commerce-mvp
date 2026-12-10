begin;

alter table public.store_order_items
  add column billed_quantity numeric not null default 0;

alter table public.store_order_items
  add constraint store_order_items_billed_quantity_check
  check (billed_quantity >= 0 and billed_quantity <= accepted_quantity);

update public.store_order_items oi
set billed_quantity = coalesce((
  select sum(psi.quantity)
  from public.pos_sale_items psi
  join public.pos_sales ps on ps.id = psi.sale_id
  where psi.source_store_order_item_id = oi.id
    and ps.source_store_order_id = oi.store_order_id
    and ps.store_id = oi.store_id
), 0);

alter table public.store_orders
  drop constraint store_orders_billing_status_check;

alter table public.store_orders
  add constraint store_orders_billing_status_check
  check (billing_status = any (array['not_billed'::text, 'partially_billed'::text, 'billed'::text]));

create unique index pos_sale_items_one_order_item_per_invoice
  on public.pos_sale_items (sale_id, source_store_order_item_id)
  where source_store_order_item_id is not null;

create or replace function private.track_lokli_order_item_billed_quantity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_source_order_id uuid;
  v_updated integer;
begin
  if new.source_store_order_item_id is null then
    return new;
  end if;

  select ps.source_store_order_id
    into v_source_order_id
  from public.pos_sales ps
  where ps.id = new.sale_id
    and ps.store_id = new.store_id;

  if v_source_order_id is null then
    raise exception 'Order-linked invoice line has no matching source order';
  end if;

  update public.store_order_items oi
  set billed_quantity = oi.billed_quantity + new.quantity
  where oi.id = new.source_store_order_item_id
    and oi.store_order_id = v_source_order_id
    and oi.store_id = new.store_id
    and oi.billed_quantity + new.quantity <= oi.accepted_quantity
  returning oi.store_order_id into v_order_id;

  if v_order_id is null then
    raise exception 'Invoice quantity exceeds the remaining accepted order quantity';
  end if;

  update public.store_orders so
  set billing_status = case
    when exists (
      select 1 from public.store_order_items oi
      where oi.store_order_id = v_order_id
        and oi.accepted_quantity > 0
    ) and not exists (
      select 1 from public.store_order_items oi
      where oi.store_order_id = v_order_id
        and oi.accepted_quantity > oi.billed_quantity
    ) then 'billed'
    when exists (
      select 1 from public.store_order_items oi
      where oi.store_order_id = v_order_id
        and oi.billed_quantity > 0
    ) then 'partially_billed'
    else 'not_billed'
  end,
  updated_at = now()
  where so.id = v_order_id;

  return new;
end;
$$;

revoke all on function private.track_lokli_order_item_billed_quantity() from public, anon, authenticated;

create trigger track_lokli_order_item_billed_quantity
after insert on public.pos_sale_items
for each row
execute function private.track_lokli_order_item_billed_quantity();

create or replace function private.refresh_lokli_order_billing_status_after_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.accepted_quantity is distinct from old.accepted_quantity then
    update public.store_orders so
    set billing_status = case
      when exists (
        select 1 from public.store_order_items oi
        where oi.store_order_id = new.store_order_id
          and oi.accepted_quantity > 0
      ) and not exists (
        select 1 from public.store_order_items oi
        where oi.store_order_id = new.store_order_id
          and oi.accepted_quantity > oi.billed_quantity
      ) then 'billed'
      when exists (
        select 1 from public.store_order_items oi
        where oi.store_order_id = new.store_order_id
          and oi.billed_quantity > 0
      ) then 'partially_billed'
      else 'not_billed'
    end,
    updated_at = now()
    where so.id = new.store_order_id;
  end if;
  return new;
end;
$$;

revoke all on function private.refresh_lokli_order_billing_status_after_acceptance() from public, anon, authenticated;

create trigger refresh_lokli_order_billing_status_after_acceptance
after update of accepted_quantity on public.store_order_items
for each row
execute function private.refresh_lokli_order_billing_status_after_acceptance();

commit;
