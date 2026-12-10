create or replace function public.get_lokli_customer_delivery_batches(p_store_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_order
  from public.store_orders
  where id=p_store_order_id and customer_id=v_user
  for share;

  if not found then
    raise exception 'Store order not found' using errcode='P0002';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',b.id,
      'batch_number',b.batch_number,
      'status',b.status,
      'dispatched_at',b.dispatched_at,
      'delivered_at',b.delivered_at,
      'proof_storage_path',v.proof_storage_path,
      'recipient_name',v.recipient_name,
      'delivery_note',v.delivery_note,
      'items',coalesce((
        select jsonb_agg(jsonb_build_object(
          'product_title',oi.product_title_snapshot,
          'quantity_unit',oi.quantity_unit_snapshot,
          'quantity',bi.quantity,
          'delivered_quantity',bi.delivered_quantity
        ) order by oi.product_title_snapshot)
        from public.store_order_delivery_batch_items bi
        join public.store_order_items oi
          on oi.id=bi.store_order_item_id
         and oi.store_order_id=bi.store_order_id
         and oi.store_id=bi.store_id
        where bi.batch_id=b.id
      ),'[]'::jsonb)
    ) order by b.batch_number
  ),'[]'::jsonb) into v_result
  from public.store_order_delivery_batches b
  left join public.store_order_delivery_batch_verifications v
    on v.batch_id=b.id
   and v.store_order_id=b.store_order_id
   and v.store_id=b.store_id
   and v.customer_id=v_user
  where b.store_order_id=v_order.id
    and b.store_id=v_order.store_id;

  return v_result;
end;
$function$;

revoke all on function public.get_lokli_customer_delivery_batches(uuid) from public,anon;
grant execute on function public.get_lokli_customer_delivery_batches(uuid) to authenticated;
