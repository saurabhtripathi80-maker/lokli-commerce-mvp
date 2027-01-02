-- Include the same published assortment rows that the retailer inventory screen shows.
create or replace function public.get_lokli_store_inventory_report(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_result jsonb;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required for this store'; end if;
 select jsonb_build_object('sku_count',count(o.sku_id),
  'on_hand_quantity',coalesce(sum(coalesce(i.on_hand_quantity,0)),0),
  'reserved_quantity',coalesce(sum(coalesce(i.reserved_quantity,0)),0),
  'available_quantity',coalesce(sum(coalesce(i.on_hand_quantity,0)-coalesce(i.reserved_quantity,0)),0),
  'low_stock_count',count(*) filter(where coalesce(i.on_hand_quantity,0)-coalesce(i.reserved_quantity,0)<=coalesce(i.reorder_level,0)),
  'zero_stock_count',count(*) filter(where coalesce(i.on_hand_quantity,0)-coalesce(i.reserved_quantity,0)<=0))
 into v_result from public.store_product_offers o left join public.store_inventory i on i.store_id=o.store_id and i.sku_id=o.sku_id
 where o.store_id=p_store_id and o.status='published' and o.available_for_sale=true;
 return v_result;
end;$$;
revoke all on function public.get_lokli_store_inventory_report(uuid) from public,anon;
grant execute on function public.get_lokli_store_inventory_report(uuid) to authenticated;