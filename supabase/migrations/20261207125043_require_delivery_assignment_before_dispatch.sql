create or replace function private.guard_lokli_order_dispatch_assignment()
returns trigger
language plpgsql
set search_path=''
as $function$
begin
  if new.status='out_for_delivery' and old.status is distinct from new.status then
    if new.delivery_assignee_user_id is null then
      raise exception 'Assign a delivery team member before dispatching this order' using errcode='23514';
    end if;
    if new.billing_status<>'billed' then
      raise exception 'Create the POS bill before dispatching this order' using errcode='23514';
    end if;
    if not exists (
      select 1 from public.store_memberships sm
      where sm.store_id=new.store_id and sm.user_id=new.delivery_assignee_user_id
        and sm.status='active' and sm.role<>'viewer'
    ) then
      raise exception 'The assigned delivery team member is no longer active in this store' using errcode='23514';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists store_order_require_delivery_assignment on public.store_orders;
create trigger store_order_require_delivery_assignment
before update of status on public.store_orders
for each row execute function private.guard_lokli_order_dispatch_assignment();
