begin;
alter table public.inventory_batches
 add column if not exists purchase_invoice_grn_item_id uuid references public.purchase_invoice_grn_items(id) on delete restrict;
create unique index if not exists inventory_batches_purchase_invoice_grn_item_unique
 on public.inventory_batches(purchase_invoice_grn_item_id) where purchase_invoice_grn_item_id is not null;
create or replace function public.convert_lokli_purchase_invoice_to_grn(
 p_intake_id uuid,
 p_idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 v_user uuid := auth.uid();
 v_intake public.purchase_invoice_intakes%rowtype;
 v_data jsonb;
 v_line jsonb;
 v_lines jsonb;
 v_sku uuid;
 v_qty numeric;
 v_free numeric;
 v_rate numeric;
 v_gst numeric;
 v_taxable bigint;
 v_tax bigint;
 v_line_total bigint;
 v_grn_id uuid := gen_random_uuid();
 v_grn_number text;
 v_item_id uuid;
 v_batch_id uuid;
 v_movement_id uuid;
 v_movement jsonb;
 v_fy text;
 v_subtotal bigint := 0;
 v_total_tax bigint := 0;
 v_total bigint;
 v_expected bigint;
 v_other bigint;
 v_discount bigint;
 v_round_off bigint;
 v_cgst bigint;
 v_sgst bigint;
 v_igst bigint;
 v_cess bigint;
 v_receipt_count integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
 select * into v_intake from public.purchase_invoice_intakes where id=p_intake_id for update;
 if not found then raise exception 'Purchase invoice not found'; end if;
 if not private.has_store_permission(v_intake.store_id,'inventory.adjust') then
   raise exception 'Inventory adjustment permission required' using errcode='42501';
 end if;
 if v_intake.status='converted_to_grn' then
   select id,grn_number into v_grn_id,v_grn_number from public.purchase_invoice_grns where intake_id=p_intake_id;
   return jsonb_build_object('status','converted_to_grn','grn_id',v_grn_id,'grn_number',v_grn_number,'already_converted',true);
 end if;
 if v_intake.status<>'approved' or v_intake.reviewed_by is null then
   raise exception 'Invoice must be explicitly reviewed and approved before GRN';
 end if;
 if exists(
   select 1
   from public.purchase_order_dispatches d
   join public.purchase_orders po on po.id=d.purchase_order_id
   where po.buyer_organization_id=(select st.organization_id from public.stores st where st.id=v_intake.store_id)
     and upper(regexp_replace(coalesce(d.supplier_invoice_number,''),'\s','','g'))=
         upper(regexp_replace(coalesce(v_intake.invoice_number,''),'\s','','g'))
     and case
       when v_intake.supplier_gstin is not null and po.supplier_gstin_snapshot is not null
         then upper(po.supplier_gstin_snapshot)=upper(v_intake.supplier_gstin)
       else upper(coalesce(po.supplier_name_snapshot,''))=upper(coalesce(v_intake.supplier_name,''))
     end
 ) then
   raise exception 'This invoice is already linked to a Lokli purchase order dispatch. Receive it from Purchasing > Purchase Orders & Goods Receipt to prevent duplicate stock.';
 end if;
 if exists(select 1 from public.purchase_invoice_grns where idempotency_key=p_idempotency_key) then
   select id,grn_number into v_grn_id,v_grn_number from public.purchase_invoice_grns where idempotency_key=p_idempotency_key;
   return jsonb_build_object('status','converted_to_grn','grn_id',v_grn_id,'grn_number',v_grn_number,'already_converted',true);
 end if;
 v_data:=v_intake.reviewed_data;
 v_lines:=v_data->'lines';
 if jsonb_typeof(v_lines)<>'array' or jsonb_array_length(v_lines)=0 then raise exception 'Approved invoice has no reviewed lines'; end if;
 v_expected:=nullif(v_data->>'invoice_total_paise','')::bigint;
 v_other:=coalesce(nullif(v_data->>'other_charges_paise','')::bigint,0);
 v_discount:=coalesce(nullif(v_data->>'discount_paise','')::bigint,0);
 v_round_off:=coalesce(nullif(v_data->>'round_off_paise','')::bigint,0);
 if v_expected is null or v_expected<0 then raise exception 'Invoice grand total is missing'; end if;
 v_fy:=case when extract(month from (now() at time zone 'Asia/Kolkata'))>=4 then to_char(now() at time zone 'Asia/Kolkata','YYYY')||'-'||right((extract(year from (now() at time zone 'Asia/Kolkata'))::integer+1)::text,2) else (extract(year from (now() at time zone 'Asia/Kolkata'))::integer-1)::text||'-'||right(to_char(now() at time zone 'Asia/Kolkata','YYYY'),2) end;
 v_grn_number:='LOK/GRN/INV/'||v_fy||'/'||substr(replace(v_grn_id::text,'-',''),1,8);
 insert into public.purchase_invoice_grns(id,grn_number,intake_id,store_id,supplier_name,supplier_gstin,invoice_number,invoice_date,invoice_total_paise,subtotal_paise,tax_paise,other_charges_paise,discount_paise,round_off_paise,received_by,idempotency_key)
 values(v_grn_id,v_grn_number,p_intake_id,v_intake.store_id,v_intake.supplier_name,v_intake.supplier_gstin,v_intake.invoice_number,v_intake.invoice_date,v_expected,0,0,v_other,v_discount,v_round_off,v_user,p_idempotency_key);

 for v_line in select value from jsonb_array_elements(v_lines)
 loop
   v_sku:=nullif(v_line->>'sku_id','')::uuid;
   v_qty:=nullif(v_line->>'quantity','')::numeric;
   v_free:=coalesce(nullif(v_line->>'free_quantity','')::numeric,0);
   v_rate:=nullif(v_line->>'unit_rate_paise','')::numeric;
   v_gst:=coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
   if v_sku is null or v_qty is null or v_qty<=0 or v_free<0 or v_rate is null or v_rate<0 then raise exception 'Invalid reviewed invoice line'; end if;
   if nullif(btrim(coalesce(v_line->>'batch_number','')),'') is null then raise exception 'Batch / lot number is required for every stock line'; end if;
   if not exists(select 1 from public.product_skus s join public.retailer_assortments a on a.sku_id=s.id where s.id=v_sku and a.retailer_organization_id=(select st.organization_id from public.stores st where st.id=v_intake.store_id) and a.status='active' and s.status='active') then raise exception 'SKU is not active in this store assortment'; end if;
   if nullif(v_line->>'expires_on','') is not null and (v_line->>'expires_on')::date<current_date then raise exception 'Expired stock cannot be received into saleable inventory'; end if;
   v_taxable:=round(v_qty*v_rate)::bigint;
   v_tax:=round(v_taxable*v_gst/100)::bigint;
   v_cgst:=coalesce(nullif(v_line->>'cgst_paise','')::bigint,0);
   v_sgst:=coalesce(nullif(v_line->>'sgst_paise','')::bigint,0);
   v_igst:=coalesce(nullif(v_line->>'igst_paise','')::bigint,0);
   v_cess:=coalesce(nullif(v_line->>'cess_paise','')::bigint,0);
   if (v_cgst+v_sgst+v_igst)>0 and abs(v_cgst+v_sgst+v_igst-v_tax)>1 then raise exception 'GST split does not match GST rate'; end if;
   if (v_cgst>0 or v_sgst>0) and (v_cgst=0 or v_sgst=0 or v_igst>0 or abs(v_cgst-v_sgst)>1) then raise exception 'Intra-state GST requires matching CGST and SGST; use IGST for inter-state supply'; end if;
   if v_igst>0 and (v_cgst>0 or v_sgst>0) then raise exception 'Do not mix IGST with CGST/SGST on the same invoice line'; end if;
   v_line_total:=v_taxable+v_tax+v_cess;
   v_tax:=v_tax+v_cess;
   v_subtotal:=v_subtotal+v_taxable;
   v_total_tax:=v_total_tax+v_tax;
   insert into public.purchase_invoice_grn_items(grn_id,store_id,sku_id,product_name_snapshot,sku_code_snapshot,hsn_code,quantity,free_quantity,unit_rate_paise,gst_rate,batch_number,manufactured_on,expires_on,taxable_amount_paise,tax_amount_paise,line_total_paise,cgst_paise,sgst_paise,igst_paise,cess_paise)
   select v_grn_id,v_intake.store_id,v_sku,p.title,s.sku_code,nullif(v_line->>'hsn_code',''),v_qty,v_free,v_rate::bigint,v_gst,btrim(v_line->>'batch_number'),nullif(v_line->>'manufactured_on','')::date,nullif(v_line->>'expires_on','')::date,v_taxable,v_tax,v_line_total,v_cgst,v_sgst,v_igst,v_cess
   from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku
   returning id into v_item_id;
   insert into public.inventory_batches(store_id,sku_id,batch_number,manufactured_on,expires_on,quantity_received,remaining_quantity,purchase_invoice_grn_item_id)
   values(v_intake.store_id,v_sku,btrim(v_line->>'batch_number'),nullif(v_line->>'manufactured_on','')::date,nullif(v_line->>'expires_on','')::date,v_qty+v_free,v_qty+v_free,v_item_id)
   returning id into v_batch_id;
   v_movement:=public.record_lokli_inventory_movement(v_intake.store_id,v_sku,'inward',v_qty+v_free,'purchase_invoice_grn_batch',v_batch_id,'Purchase invoice '||v_intake.invoice_number);
   select m.id into v_movement_id from public.inventory_movements m where m.store_id=v_intake.store_id and m.sku_id=v_sku and m.reference_type='purchase_invoice_grn_batch' and m.reference_id=v_batch_id order by m.created_at desc,m.id desc limit 1;
   update public.inventory_batches set source_movement_id=v_movement_id where id=v_batch_id;
 end loop;
 v_total:=v_subtotal+v_total_tax+v_other-v_discount+v_round_off;
 if abs(v_total-v_expected)>1 then raise exception 'Approved invoice totals no longer reconcile with GRN'; end if;
 update public.purchase_invoice_grns set subtotal_paise=v_subtotal,tax_paise=v_total_tax where id=v_grn_id;
 update public.purchase_invoice_intakes set status='converted_to_grn',goods_receipt_id=null,invoice_grn_id=v_grn_id,updated_at=now() where id=p_intake_id;
 insert into public.purchase_invoice_review_events(intake_id,store_id,actor_user_id,action,reviewed_snapshot,review_note)
 values(p_intake_id,v_intake.store_id,v_user,'approved',v_data,'Inventory posted via GRN '||v_grn_number);
 return jsonb_build_object('status','converted_to_grn','grn_id',v_grn_id,'grn_number',v_grn_number,'subtotal_paise',v_subtotal,'tax_paise',v_total_tax,'invoice_total_paise',v_expected);
end;
$$;




revoke all on function public.convert_lokli_purchase_invoice_to_grn(uuid,uuid) from public,anon;
grant execute on function public.convert_lokli_purchase_invoice_to_grn(uuid,uuid) to authenticated;
commit;
