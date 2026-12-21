create or replace function public.create_lokli_supplier_product_recall(
 p_supplier_organization_id uuid,p_sku_id uuid,p_batch_number text,p_severity text,p_reason text,p_description text,p_evidence_reference text default null
) returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_supplier_id uuid:=p_supplier_organization_id;v_recall_id uuid;v_recall_number text;v_count integer;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_lokli_org_member(v_supplier_id,'supplier') or private.is_lokli_manufacturer_organization(v_supplier_id) then
  raise exception 'Active supplier organisation membership required' using errcode='42501';
 end if;
 if not exists(select 1 from public.product_skus where id=p_sku_id) then raise exception 'SKU not found'; end if;
 if p_batch_number is null or length(btrim(p_batch_number)) not between 1 and 100
  or p_severity not in ('low','medium','high','critical')
  or p_reason not in ('quality_defect','contamination_risk','lab_failure','label_error','expiry_error','regulatory_notice','other')
  or p_description is null or length(btrim(p_description)) not between 3 and 2000 then
  raise exception 'Enter valid batch, severity, recall reason and description';
 end if;
 if not exists(select 1 from public.supplier_warehouse_stock where supplier_organization_id=v_supplier_id and sku_id=p_sku_id and batch_number=btrim(p_batch_number))
  and not exists(
   select 1 from public.inventory_batches ib
   where ib.sku_id=p_sku_id and ib.batch_number=btrim(p_batch_number)
    and (
     exists(select 1 from public.purchase_goods_receipt_items gri
      join public.purchase_goods_receipts gr on gr.id=gri.goods_receipt_id
      join public.purchase_orders po on po.id=gr.purchase_order_id
      where gri.id=ib.goods_receipt_item_id and po.supplier_organization_id=v_supplier_id)
     or exists(select 1 from public.purchase_invoice_grn_items igi
      join public.purchase_invoice_grns ig on ig.id=igi.grn_id
      join public.organizations so on so.id=v_supplier_id and so.organization_type='supplier'
      where igi.id=ib.purchase_invoice_grn_item_id
       and nullif(regexp_replace(upper(coalesce(ig.supplier_gstin,'')),'\\s','','g'),'') is not null
       and regexp_replace(upper(ig.supplier_gstin),'\\s','','g')=regexp_replace(upper(coalesce(so.gstin,'')),'\\s','','g'))
    )
  ) then
  raise exception 'This SKU and batch are not traceable to the supplier warehouse or a GST-verified retailer GRN';
 end if;
 v_recall_number:='RCL-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.supplier_product_recalls(recall_number,supplier_organization_id,sku_id,batch_number,severity,reason,description,evidence_reference,initiated_by)
 values(v_recall_number,v_supplier_id,p_sku_id,btrim(p_batch_number),p_severity,p_reason,btrim(p_description),nullif(btrim(p_evidence_reference),''),auth.uid())
 returning id into v_recall_id;
 insert into public.supplier_product_recall_lots(recall_id,supplier_organization_id,source_type,source_record_id,organization_id,organization_type,location_label,quantity_at_issue)
 select v_recall_id,v_supplier_id,'supplier_warehouse',s.id,v_supplier_id,'supplier',w.name,greatest(s.available_quantity-s.reserved_quantity,0)
 from public.supplier_warehouse_stock s join public.supplier_warehouses w on w.id=s.warehouse_id
 where s.supplier_organization_id=v_supplier_id and s.sku_id=p_sku_id and s.batch_number=btrim(p_batch_number)
 on conflict(recall_id,source_type,source_record_id) do nothing;
 insert into public.supplier_product_recall_lots(recall_id,supplier_organization_id,source_type,source_record_id,organization_id,organization_type,location_label,quantity_at_issue)
 select v_recall_id,v_supplier_id,'retailer_inventory',ib.id,st.organization_id,'retailer',st.name,ib.remaining_quantity
 from public.inventory_batches ib join public.stores st on st.id=ib.store_id
 where ib.sku_id=p_sku_id and ib.batch_number=btrim(p_batch_number) and ib.remaining_quantity>0
 and (
  exists(select 1 from public.purchase_goods_receipt_items gri
   join public.purchase_goods_receipts gr on gr.id=gri.goods_receipt_id
   join public.purchase_orders po on po.id=gr.purchase_order_id
   where gri.id=ib.goods_receipt_item_id and po.supplier_organization_id=v_supplier_id)
  or exists(select 1 from public.purchase_invoice_grn_items igi
   join public.purchase_invoice_grns ig on ig.id=igi.grn_id
   join public.organizations so on so.id=v_supplier_id and so.organization_type='supplier'
   where igi.id=ib.purchase_invoice_grn_item_id
    and nullif(regexp_replace(upper(coalesce(ig.supplier_gstin,'')),'\\s','','g'),'') is not null
    and regexp_replace(upper(ig.supplier_gstin),'\\s','','g')=regexp_replace(upper(coalesce(so.gstin,'')),'\\s','','g'))
 )
 on conflict(recall_id,source_type,source_record_id) do nothing;
 select count(*) into v_count from public.supplier_product_recall_lots where recall_id=v_recall_id;
 if v_count=0 then raise exception 'No affected warehouse or retailer inventory lots were found'; end if;
 return v_recall_id;
end;
$function$;
revoke all on function public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text) from public,anon;
grant execute on function public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text) to authenticated;
