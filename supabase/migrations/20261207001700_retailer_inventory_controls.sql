create or replace function private.set_lokli_inventory_reorder_level(
  p_store_id uuid,p_sku_id uuid,p_reorder_level numeric
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_inventory public.store_inventory%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_id is null or p_sku_id is null or p_reorder_level is null
     or p_reorder_level<0 or p_reorder_level<>round(p_reorder_level,3) then
    raise exception 'Enter a valid non-negative reorder level (maximum 3 decimal places)' using errcode='22023';
  end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'You do not have permission to change inventory settings' using errcode='42501';
  end if;
  if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id
    where s.id=p_sku_id and s.status='active' and p.status='active') then
    raise exception 'Active product SKU not found' using errcode='P0002';
  end if;
  insert into public.store_inventory(store_id,sku_id,reorder_level)
  values(p_store_id,p_sku_id,p_reorder_level)
  on conflict(store_id,sku_id) do update set reorder_level=excluded.reorder_level,updated_at=now()
  returning * into v_inventory;
  return jsonb_build_object('store_id',v_inventory.store_id,'sku_id',v_inventory.sku_id,
    'reorder_level',v_inventory.reorder_level,'on_hand_quantity',v_inventory.on_hand_quantity,
    'reserved_quantity',v_inventory.reserved_quantity);
end;
$$;
create or replace function public.set_lokli_inventory_reorder_level(
  p_store_id uuid,p_sku_id uuid,p_reorder_level numeric
) returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.set_lokli_inventory_reorder_level(p_store_id,p_sku_id,p_reorder_level); $$;
revoke all on function private.set_lokli_inventory_reorder_level(uuid,uuid,numeric) from public,anon,authenticated;
grant execute on function private.set_lokli_inventory_reorder_level(uuid,uuid,numeric) to authenticated;
revoke all on function public.set_lokli_inventory_reorder_level(uuid,uuid,numeric) from public,anon;
grant execute on function public.set_lokli_inventory_reorder_level(uuid,uuid,numeric) to authenticated;
