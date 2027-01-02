alter table public.inventory_batches alter column goods_receipt_item_id drop not null;
alter table public.inventory_batches drop constraint if exists inventory_batches_goods_receipt_item_id_key;
create unique index if not exists inventory_batches_goods_receipt_item_id_uidx
 on public.inventory_batches(goods_receipt_item_id) where goods_receipt_item_id is not null;
alter table public.inventory_batches add column if not exists source_movement_id uuid references public.inventory_movements(id) on delete restrict;
create unique index if not exists inventory_batches_source_movement_uidx on public.inventory_batches(source_movement_id) where source_movement_id is not null;

create or replace function public.record_lokli_inventory_batch_inward(
 p_store_id uuid,p_sku_id uuid,p_quantity numeric,p_batch_number text,
 p_manufactured_on date default null,p_expires_on date default null,p_note text default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_batch_id uuid; v_movement jsonb; v_movement_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_id is null or p_sku_id is null then raise exception 'Store and SKU are required'; end if;
 if p_quantity is null or p_quantity<=0 or p_quantity<>round(p_quantity,3) then raise exception 'Quantity must be positive with up to three decimal places'; end if;
 if p_batch_number is null or length(btrim(p_batch_number)) not between 1 and 80 then raise exception 'Batch / lot number is required (maximum 80 characters)'; end if;
 if p_manufactured_on is not null and p_expires_on is not null and p_expires_on<p_manufactured_on then raise exception 'Expiry date cannot be earlier than manufacturing date'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Inventory adjustment permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=p_sku_id and s.status='active' and p.status='active') then raise exception 'Active SKU not found'; end if;
 insert into public.inventory_batches(store_id,sku_id,batch_number,manufactured_on,expires_on,quantity_received,remaining_quantity)
 values(p_store_id,p_sku_id,btrim(p_batch_number),p_manufactured_on,p_expires_on,p_quantity,p_quantity) returning id into v_batch_id;
 v_movement:=public.record_lokli_inventory_movement(p_store_id,p_sku_id,'inward',p_quantity,'manual_batch_inward',v_batch_id,p_note);
 select id into v_movement_id from public.inventory_movements where reference_type='manual_batch_inward' and reference_id=v_batch_id;
 update public.inventory_batches set source_movement_id=v_movement_id where id=v_batch_id;
 return jsonb_build_object('batch_id',v_batch_id,'movement_id',v_movement_id,'inventory',v_movement,'batch_tracking_enabled',true);
end;
$function$;
revoke all on function public.record_lokli_inventory_batch_inward(uuid,uuid,numeric,text,date,date,text) from public,anon;
grant execute on function public.record_lokli_inventory_batch_inward(uuid,uuid,numeric,text,date,date,text) to authenticated;
