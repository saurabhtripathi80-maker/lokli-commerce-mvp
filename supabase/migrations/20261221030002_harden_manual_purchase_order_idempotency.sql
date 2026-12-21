do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('public.create_lokli_manual_purchase_order(uuid,uuid,date,jsonb,text,uuid)'::regprocedure)
    into v_definition;
  v_old := $old$
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 if exists(select 1 from public.purchase_orders where idempotency_key=p_idempotency_key) then
  return (select jsonb_build_object('purchase_order_id',id,'purchase_order_number',po_number,'already_created',true) from public.purchase_orders where idempotency_key=p_idempotency_key);
 end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Purchasing permission required' using errcode='42501'; end if;
$old$;
  v_new := $new$
 if not private.has_store_permission(p_store_id,'inventory.adjust') then
  raise exception 'Purchasing permission required' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 if exists(select 1 from public.purchase_orders where idempotency_key=p_idempotency_key) then
  if not exists(
   select 1 from public.purchase_orders po
   where po.idempotency_key=p_idempotency_key
    and po.created_by=v_user
    and po.delivery_store_id=p_store_id
    and po.supplier_organization_id=p_supplier_organization_id
    and po.expected_delivery_date=p_expected_delivery_date
    and po.buyer_note=left(coalesce(p_note,''),500)
    and (select count(*) from public.purchase_order_items poi where poi.purchase_order_id=po.id)=jsonb_array_length(p_items)
    and not exists(
     select 1 from jsonb_array_elements(p_items) as item(value)
     where not exists(
      select 1 from public.purchase_order_items poi
      where poi.purchase_order_id=po.id
       and poi.sku_id=(item.value->>'sku_id')::uuid
       and poi.ordered_quantity=(item.value->>'quantity')::numeric
       and poi.unit_price_paise=(item.value->>'unit_price_paise')::bigint
     )
    )
  ) then
   raise exception 'Idempotency key has already been used for a different purchase order request' using errcode='23505';
  end if;
  return (select jsonb_build_object('purchase_order_id',id,'purchase_order_number',po_number,'already_created',true)
          from public.purchase_orders where idempotency_key=p_idempotency_key);
 end if;
$new$;
  if position(v_old in v_definition)=0 then
    raise exception 'Expected purchase-order idempotency block was not found; migration aborted';
  end if;
  v_definition := replace(v_definition,v_old,v_new);
  execute v_definition;
end
$migration$;
