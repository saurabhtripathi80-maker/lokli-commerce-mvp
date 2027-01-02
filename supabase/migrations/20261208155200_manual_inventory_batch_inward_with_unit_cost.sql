create or replace function public.record_lokli_inventory_batch_inward_with_cost(
 p_store_id uuid,p_sku_id uuid,p_quantity numeric,p_batch_number text,
 p_manufactured_on date default null,p_expires_on date default null,p_note text default null,p_unit_cost_paise bigint default null
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_batch_id uuid; v_movement jsonb; v_movement_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_id is null or p_sku_id is null then raise exception 'Store and SKU are required'; end if;
 if p_quantity is null or p_quantity<=0 or p_quantity<>round(p_quantity,3) then raise exception 'Quantity must be positive with up to three decimal places'; end if;
 if p_batch_number is null or length(btrim(p_batch_number)) not between 1 and 80 then raise exception 'Batch / lot number is required (maximum 80 characters)'; end if;
 if p_manufactured_on is not null and p_expires_on is not null and p_expires_on<p_manufactured_on then raise exception 'Expiry date cannot be earlier than manufacturing date'; end if;
 if p_unit_cost_paise is not null and p_unit_cost_paise<0 then raise exception 'Unit cost cannot be negative'; end if;
 if p_unit_cost_paise is not null and p_unit_cost_paise>100000000 then raise exception 'Unit cost is above the supported range'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Inventory adjustment permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=p_sku_id and s.status='active' and p.status='active') then raise exception 'Active SKU not found'; end if;
 insert into public.inventory_batches(store_id,sku_id,batch_number,manufactured_on,expires_on,quantity_received,remaining_quantity,unit_cost_paise)
 values(p_store_id,p_sku_id,btrim(p_batch_number),p_manufactured_on,p_expires_on,p_quantity,p_quantity,p_unit_cost_paise) returning id into v_batch_id;
 v_movement:=public.record_lokli_inventory_movement(p_store_id,p_sku_id,'inward',p_quantity,'manual_batch_inward',v_batch_id,p_note);
 select id into v_movement_id from public.inventory_movements where reference_type='manual_batch_inward' and reference_id=v_batch_id;
 update public.inventory_batches set source_movement_id=v_movement_id where id=v_batch_id;
 return jsonb_build_object('batch_id',v_batch_id,'movement_id',v_movement_id,'inventory',v_movement,'batch_tracking_enabled',true,'cost_recorded',p_unit_cost_paise is not null);
end; $$;
revoke all on function public.record_lokli_inventory_batch_inward_with_cost(uuid,uuid,numeric,text,date,date,text,bigint) from public,anon;
grant execute on function public.record_lokli_inventory_batch_inward_with_cost(uuid,uuid,numeric,text,date,date,text,bigint) to authenticated;
