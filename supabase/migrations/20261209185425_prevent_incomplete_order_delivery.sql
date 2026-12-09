-- Prevent an online order from being marked delivered while any accepted line remains unavailable or unbilled.
-- This is a fail-safe guard across retailer, delivery-team, and customer-OTP completion paths.
create or replace function private.guard_lokli_order_delivery_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_unavailable numeric(14,3);
  v_unbilled integer;
  v_item_count integer;
begin
  if new.status = 'delivered' and old.status is distinct from new.status then
    select
      count(*)::integer,
      coalesce(sum(oi.unavailable_quantity), 0)::numeric(14,3),
      count(*) filter (
        where oi.accepted_quantity > 0
          and oi.fulfilment_status not in ('billed', 'fulfilled')
      )::integer
    into v_item_count, v_unavailable, v_unbilled
    from public.store_order_items oi
    where oi.store_order_id = new.id
      and oi.store_id = new.store_id;

    if v_item_count = 0 then
      raise exception 'An order without item lines cannot be completed as delivered'
        using errcode = '23514';
    end if;

    if v_unavailable > 0 then
      raise exception 'Order still has unavailable items. Keep it open until all items are fulfilled.'
        using errcode = '23514';
    end if;

    if new.billing_status <> 'billed' or v_unbilled > 0 then
      raise exception 'All accepted items must be billed before delivery completion.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_lokli_order_delivery_completion() from public, anon, authenticated;

drop trigger if exists guard_lokli_order_delivery_completion on public.store_orders;
create trigger guard_lokli_order_delivery_completion
before update of status on public.store_orders
for each row
execute function private.guard_lokli_order_delivery_completion();
