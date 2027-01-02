begin;

create or replace function private.guard_lokli_order_cancellation_after_billing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'cancelled'
     and old.status is distinct from new.status
     and (
       coalesce(old.billing_status, 'not_billed') <> 'not_billed'
       or coalesce(old.billed_total_paise, 0) > 0
       or exists (
         select 1
         from public.store_order_items oi
         where oi.store_order_id = old.id
           and oi.store_id = old.store_id
           and oi.billed_quantity > 0
       )
     ) then
    raise exception 'This order already has billed quantities or an invoice. Reconcile the invoice before cancelling the order.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_lokli_order_cancellation_after_billing() from public, anon, authenticated;

drop trigger if exists guard_lokli_order_cancellation_after_billing on public.store_orders;
create trigger guard_lokli_order_cancellation_after_billing
before update of status on public.store_orders
for each row
execute function private.guard_lokli_order_cancellation_after_billing();

comment on function private.guard_lokli_order_cancellation_after_billing() is
  'Prevents standard order cancellation after any quantity has been billed or an invoice total exists; invoice reconciliation is required first.';

commit;
