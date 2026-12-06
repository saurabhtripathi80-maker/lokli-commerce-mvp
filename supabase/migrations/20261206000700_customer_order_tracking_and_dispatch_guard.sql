-- Customers may read timeline rows for their own store orders only.
drop policy if exists store_order_events_customer_read on public.store_order_events;
create policy store_order_events_customer_read
on public.store_order_events for select to authenticated
using (exists (
  select 1 from public.store_orders so
  where so.id = store_order_events.store_order_id
    and so.customer_id = (select auth.uid())
));

-- Guard the order lifecycle if an earlier database revision lacks these checks.
do $migration$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_catalog.pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure);
  if position('Create the POS bill before dispatching this order' in v_definition) = 0 then
    v_updated := pg_catalog.replace(
      v_definition,
      $old$if v_order.status <> 'ready_for_dispatch' then raise exception 'Order must be ready before dispatch' using errcode='23514'; end if;$old$,
      $new$if v_order.status <> 'ready_for_dispatch' then raise exception 'Order must be ready before dispatch' using errcode='23514'; end if;
    if v_order.billing_status <> 'billed' then raise exception 'Create the POS bill before dispatching this order' using errcode='23514'; end if;$new$
    );
    if v_updated = v_definition then raise exception 'Unable to add billing guard before dispatch'; end if;
    v_definition := v_updated;
  end if;
  if position('Order must be billed before it can be delivered' in v_definition) = 0 then
    v_updated := pg_catalog.replace(
      v_definition,
      $old$if v_order.status <> 'out_for_delivery' then raise exception 'Only dispatched orders can be marked delivered' using errcode='23514'; end if;$old$,
      $new$if v_order.status <> 'out_for_delivery' then raise exception 'Only dispatched orders can be marked delivered' using errcode='23514'; end if;
    if v_order.billing_status <> 'billed' then raise exception 'Order must be billed before it can be delivered' using errcode='23514'; end if;$new$
    );
    if v_updated = v_definition then raise exception 'Unable to add billing guard before delivery'; end if;
    v_definition := v_updated;
  end if;
  if position('Complete the refund workflow before cancellation' in v_definition) = 0 then
    v_updated := pg_catalog.replace(
      v_definition,
      $old$if v_order.status not in ('accepted','preparing','ready_for_dispatch') then
      raise exception 'This order can no longer be cancelled from its current status' using errcode='23514';
    end if;$old$,
      $new$if v_order.status not in ('accepted','preparing','ready_for_dispatch') then
      raise exception 'This order can no longer be cancelled from its current status' using errcode='23514';
    end if;
    if v_order.billing_status = 'billed' then
      raise exception 'This order is already billed. Complete the refund workflow before cancellation.' using errcode='23514';
    end if;$new$
    );
    if v_updated = v_definition then raise exception 'Unable to add billing guard before cancellation'; end if;
    v_definition := v_updated;
  end if;
  execute v_definition;
end
$migration$;

revoke all on function public.manage_lokli_store_order(uuid,text,text) from public, anon;
grant execute on function public.manage_lokli_store_order(uuid,text,text) to authenticated;
