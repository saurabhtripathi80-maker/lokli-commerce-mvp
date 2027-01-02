-- Align the dev return-request RPC with the existing return-reason constraint.
-- Production and the original migration source already support missing_item;
-- dev's live function was missing that allowed reason. Forward-only fix.
create or replace function public.create_lokli_customer_return_request(
 p_store_order_id uuid,p_reason text,p_note text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=(select auth.uid()); v_order public.store_orders%rowtype;
 v_return_id uuid; v_return_number text; v_item jsonb; v_order_item public.store_order_items%rowtype;
 v_qty numeric; v_already numeric;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_order from public.store_orders where id=p_store_order_id and customer_id=v_user for update;
 if not found then raise exception 'Order not found for this customer' using errcode='P0002'; end if;
 if v_order.status<>'delivered' or v_order.delivered_at is null or v_order.delivered_at<now()-interval '7 days' then
  raise exception 'Returns can be requested within 7 days after verified delivery' using errcode='23514';
 end if;
 if p_reason not in ('wrong_item','damaged_on_delivery','missing_item','quality_issue','other')
  or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>30
  or (p_note is not null and length(btrim(p_note))>1000) then
  raise exception 'Enter a valid return reason, note and at least one item' using errcode='22023';
 end if;
 v_return_number:='LKR-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.customer_order_returns(return_number,store_order_id,store_id,customer_id,reason,customer_note)
 values(v_return_number,v_order.id,v_order.store_id,v_user,p_reason,nullif(btrim(p_note),'')) returning id into v_return_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_order_item from public.store_order_items
   where id=(v_item->>'store_order_item_id')::uuid and store_order_id=v_order.id and store_id=v_order.store_id for update;
  if not found then raise exception 'A return item does not belong to this delivered order'; end if;
  v_qty:=nullif(v_item->>'quantity','')::numeric;
  if v_qty is null or v_qty<=0 or v_qty<>round(v_qty,3) then raise exception 'Return quantity must be positive with at most three decimals'; end if;
  select coalesce(sum(ri.requested_quantity),0) into v_already
  from public.customer_order_return_items ri
  join public.customer_order_returns r on r.id=ri.return_id
  where ri.store_order_item_id=v_order_item.id and r.status not in ('rejected','closed');
  if v_qty>greatest(0,coalesce(v_order_item.billed_quantity,0)-v_already) then
   raise exception 'Return quantity exceeds the billed quantity remaining for this item';
  end if;
  insert into public.customer_order_return_items(return_id,store_order_item_id,sku_id,requested_quantity)
  values(v_return_id,v_order_item.id,v_order_item.sku_id,v_qty);
 end loop;
 if not exists(select 1 from public.customer_order_return_items where return_id=v_return_id) then raise exception 'At least one item is required'; end if;
 insert into public.customer_order_return_events(return_id,from_status,to_status,actor_user_id,note)
 values(v_return_id,null,'requested',v_user,nullif(btrim(p_note),''));
 return v_return_id;
end;
$function$;
revoke all on function public.create_lokli_customer_return_request(uuid,text,text,jsonb) from public,anon;
grant execute on function public.create_lokli_customer_return_request(uuid,text,text,jsonb) to authenticated;
