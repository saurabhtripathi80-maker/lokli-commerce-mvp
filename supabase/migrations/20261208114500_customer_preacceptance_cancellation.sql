create or replace function public.cancel_lokli_customer_order(p_store_order_id uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_user uuid := (select auth.uid()); v_order public.store_orders%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_order_id is null or (p_reason is not null and length(btrim(p_reason))>300) then raise exception 'Invalid cancellation request.' using errcode='22023'; end if;
 select * into v_order from public.store_orders where id=p_store_order_id for update;
 if not found or v_order.customer_id<>v_user then raise exception 'Order not found.' using errcode='P0002'; end if;
 if v_order.status<>'placed' or v_order.billing_status<>'not_billed' then
  raise exception 'Customer cancellation is available only before the store accepts the order. Contact the store for help.' using errcode='23514';
 end if;
 update public.store_orders set status='cancelled',cancelled_at=now(),updated_at=now() where id=v_order.id;
 update public.store_order_substitution_proposals set status='expired',updated_at=now()
 where store_order_id=v_order.id and status='pending';
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'cancelled',v_order.status,'cancelled',coalesce(nullif(btrim(p_reason),''),'Customer cancelled before store acceptance'),jsonb_build_object('cancelled_by','customer'),v_user);
 return jsonb_build_object('store_order_id',v_order.id,'status','cancelled');
end;
$function$;
revoke all on function public.cancel_lokli_customer_order(uuid,text) from public,anon;
grant execute on function public.cancel_lokli_customer_order(uuid,text) to authenticated;
