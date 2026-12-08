create or replace function private.sync_lokli_checkout_group_status()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_group_id uuid := coalesce(new.checkout_group_id,old.checkout_group_id);
begin
 update public.checkout_groups cg
 set status=case
   when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_group_id and so.status not in ('delivered','rejected','cancelled')) then
     case when exists(select 1 from public.store_orders so where so.checkout_group_id=v_group_id and so.status='delivered')
       then 'completed' else 'cancelled' end
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_group_id and so.status in ('rejected','cancelled'))
     then 'partially_cancelled'
   else 'placed'
 end,
 updated_at=now()
 where cg.id=v_group_id;
 return coalesce(new,old);
end;
$function$;

drop trigger if exists store_order_checkout_group_status_sync on public.store_orders;
create trigger store_order_checkout_group_status_sync
after insert or update of status on public.store_orders
for each row execute function private.sync_lokli_checkout_group_status();

create or replace function private.expire_lokli_order_substitutions()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 if new.status not in ('accepted','preparing') or new.billing_status='billed' then
   update public.store_order_substitution_proposals
   set status='expired',updated_at=now()
   where store_order_id=new.id and status='pending';
 end if;
 return new;
end;
$function$;
drop trigger if exists expire_lokli_order_substitutions on public.store_orders;
create trigger expire_lokli_order_substitutions
after update of status,billing_status on public.store_orders
for each row execute function private.expire_lokli_order_substitutions();

-- The customer decision function is the only write path for proposal responses.
revoke all on function private.sync_lokli_checkout_group_status() from public,anon,authenticated;
revoke all on function private.expire_lokli_order_substitutions() from public,anon,authenticated;
