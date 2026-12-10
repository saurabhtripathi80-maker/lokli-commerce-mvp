create or replace function private.consume_lokli_inventory_batches()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_remaining numeric(14,3); v_batch record; v_take numeric(14,3);
begin
 if new.on_hand_delta>=0 then return new; end if;
 if new.reference_type='batch_expiry_writeoff' then return new; end if;
 v_remaining:=abs(new.on_hand_delta);
 for v_batch in
  select b.id,b.remaining_quantity from public.inventory_batches b
  where b.store_id=new.store_id and b.sku_id=new.sku_id and b.remaining_quantity>0
   and ((new.movement_type in ('sale','fulfilment') and (b.expires_on is null or b.expires_on>=((now() at time zone 'Asia/Kolkata')::date)))
    or (new.movement_type='expiry' and b.expires_on<=((now() at time zone 'Asia/Kolkata')::date))
    or new.movement_type in ('damage','adjustment'))
  order by b.expires_on asc nulls last,b.created_at asc,b.id for update
 loop
  exit when v_remaining<=0;
  v_take:=least(v_remaining,v_batch.remaining_quantity);
  update public.inventory_batches set remaining_quantity=remaining_quantity-v_take where id=v_batch.id;
  v_remaining:=v_remaining-v_take;
 end loop;
 return new;
end;
$function$;
revoke all on function private.consume_lokli_inventory_batches() from public,anon,authenticated;

create or replace function private.guard_lokli_expired_batch_stock()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
 v_on_hand_before numeric(14,3);
 v_reserved_before numeric(14,3);
 v_reserved_consumed numeric(14,3);
 v_expired_batches numeric(14,3);
 v_valid_available numeric(14,3);
begin
 if new.movement_type not in ('sale','fulfilment','reservation','expiry') then return new; end if;
 select i.on_hand_quantity-new.on_hand_delta,i.reserved_quantity-new.reserved_delta
 into v_on_hand_before,v_reserved_before
 from public.store_inventory i
 where i.store_id=new.store_id and i.sku_id=new.sku_id;
 if not found then return new; end if;
 v_reserved_consumed:=case when new.movement_type in ('sale','fulfilment') then greatest(0,-new.reserved_delta) else 0 end;
 select coalesce(sum(b.remaining_quantity),0) into v_expired_batches
 from public.inventory_batches b
 where b.store_id=new.store_id and b.sku_id=new.sku_id
 and b.remaining_quantity>0
 and b.expires_on<=((now() at time zone 'Asia/Kolkata')::date);
 v_valid_available:=greatest(0,v_on_hand_before-v_reserved_before+v_reserved_consumed-v_expired_batches);
 if new.movement_type in ('sale','fulfilment') and abs(new.on_hand_delta)>v_valid_available then
  raise exception 'Sale blocked: stock includes expired batches or stock reserved for other orders.' using errcode='23514';
 end if;
 if new.movement_type='reservation' and new.reserved_delta>greatest(0,v_on_hand_before-v_reserved_before-v_expired_batches) then
  raise exception 'Reservation blocked: expired batches are not available for customer orders.' using errcode='23514';
 end if;
 if new.movement_type='expiry' and v_expired_batches>0 and abs(new.on_hand_delta)>v_expired_batches then
  raise exception 'Expiry write-off cannot exceed the remaining quantity of expired batches.' using errcode='23514';
 end if;
 return new;
end;
$function$;
revoke all on function private.guard_lokli_expired_batch_stock() from public,anon,authenticated;
