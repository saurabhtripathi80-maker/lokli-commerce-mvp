create or replace function private.create_lokli_supplier_adjustment_note_v2(
 p_invoice_id uuid,p_note_type text,p_note_number text,p_note_date date,p_reason text,
 p_document_reference text,p_round_off_paise bigint,p_items jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_base jsonb; v_note_id uuid; v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype;
 v_item jsonb; v_invoice_item public.purchase_supplier_invoice_items%rowtype; v_po_item public.purchase_order_items%rowtype;
 v_qty numeric; v_rate bigint; v_taxable bigint; v_cgst bigint; v_sgst bigint; v_igst bigint; v_cess bigint;
 v_gst numeric; v_reason text; v_reserved_qty numeric; v_expected_tax bigint; v_expected_cgst bigint;
 v_taxable_sum bigint:=0; v_cgst_sum bigint:=0; v_sgst_sum bigint:=0; v_igst_sum bigint:=0; v_cess_sum bigint:=0; v_lines_total bigint:=0;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_note_type not in ('credit_note','debit_note') then raise exception 'Choose credit note or debit note'; end if;
 if p_note_date is null or p_note_date>current_date then raise exception 'Adjustment note date must be today or earlier'; end if;
 if length(btrim(coalesce(p_note_number,'')))=0 or length(btrim(coalesce(p_reason,'')))<5 then raise exception 'Note number and a clear reason are required'; end if;
 if abs(coalesce(p_round_off_paise,0))>100 then raise exception 'Round-off cannot exceed ₹1.00'; end if;
 if jsonb_typeof(coalesce(p_items,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_items,'[]'::jsonb))=0 then raise exception 'Add at least one SKU line for a SKU-wise adjustment note'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) as e(value) group by value->>'invoice_item_id' having count(*)>1) then raise exception 'Use one adjustment row per invoice SKU line'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
 if p_note_type='credit_note' and not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can issue a credit note' using errcode='42501'; end if;
 if p_note_type='debit_note' and not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can issue a debit note' using errcode='42501'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_qty:=nullif(v_item->>'adjustment_quantity','')::numeric; v_rate:=nullif(v_item->>'unit_rate_paise','')::bigint;
  v_taxable:=nullif(v_item->>'taxable_amount_paise','')::bigint; v_cgst:=coalesce(nullif(v_item->>'cgst_paise','')::bigint,0);
  v_sgst:=coalesce(nullif(v_item->>'sgst_paise','')::bigint,0); v_igst:=coalesce(nullif(v_item->>'igst_paise','')::bigint,0);
  v_cess:=coalesce(nullif(v_item->>'cess_paise','')::bigint,0); v_gst:=nullif(v_item->>'gst_rate','')::numeric;
  v_reason:=left(btrim(coalesce(v_item->>'reason','')),500);
  if v_qty is null or v_qty<=0 or v_qty>1000000 or v_rate is null or v_rate<0 or v_taxable is null or v_taxable<0
     or v_gst is null or v_gst<0 or v_gst>100 or length(v_reason)<3 or least(v_cgst,v_sgst,v_igst,v_cess)<0 then
    raise exception 'Each SKU line needs valid quantity, rate, GST, values and reason';
  end if;
  if abs(v_taxable-round(v_qty*v_rate)::bigint)>1 then
    raise exception 'SKU taxable value must match adjustment quantity multiplied by unit rate (±1 paisa rounding tolerance)';
  end if;
  if (v_cgst>0 or v_sgst>0) and v_igst>0 then raise exception 'A SKU line cannot contain both CGST/SGST and IGST'; end if;
  v_expected_tax:=round(v_taxable*v_gst/100)::bigint;
  if v_igst>0 or (v_cgst=0 and v_sgst=0) then
   if v_cgst<>0 or v_sgst<>0 or abs(v_igst-v_expected_tax)>1 then
    raise exception 'IGST amount does not match taxable value and GST rate (±1 paisa tolerance)';
   end if;
  else
   v_expected_cgst:=round(v_expected_tax::numeric/2)::bigint;
   if v_igst<>0 or abs((v_cgst+v_sgst)-v_expected_tax)>1 or abs(v_cgst-v_expected_cgst)>1 or abs(v_sgst-(v_expected_tax-v_expected_cgst))>1 then
    raise exception 'CGST and SGST must be an equal split of GST calculated on taxable value (±1 paisa tolerance)';
   end if;
  end if;
  select * into v_invoice_item from public.purchase_supplier_invoice_items where id=(v_item->>'invoice_item_id')::uuid and invoice_id=p_invoice_id;
  if not found then raise exception 'SKU line does not belong to the selected supplier invoice'; end if;
  select * into v_po_item from public.purchase_order_items where id=v_invoice_item.purchase_order_item_id and sku_id=v_invoice_item.sku_id;
  if not found then raise exception 'Original purchase order SKU mapping was not found'; end if;
  select coalesce(sum(ai.adjustment_quantity),0) into v_reserved_qty
   from public.supplier_invoice_adjustment_note_items ai
   join public.supplier_invoice_adjustment_notes an on an.id=ai.adjustment_note_id
   where ai.invoice_item_id=v_invoice_item.id and an.status in ('issued','applied');
  if v_qty>v_invoice_item.invoiced_quantity-v_reserved_qty then
   raise exception 'Adjustment quantity exceeds the unreserved invoiced quantity for SKU %',v_po_item.sku_code_snapshot;
  end if;
  v_taxable_sum:=v_taxable_sum+v_taxable; v_cgst_sum:=v_cgst_sum+v_cgst; v_sgst_sum:=v_sgst_sum+v_sgst;
  v_igst_sum:=v_igst_sum+v_igst; v_cess_sum:=v_cess_sum+v_cess; v_lines_total:=v_lines_total+v_taxable+v_cgst+v_sgst+v_igst+v_cess;
 end loop;
 v_base:=private.create_lokli_supplier_adjustment_note(p_invoice_id,p_note_type,p_note_number,p_note_date,p_reason,p_document_reference,
  v_taxable_sum,v_cgst_sum,v_sgst_sum,v_igst_sum,v_cess_sum,coalesce(p_round_off_paise,0));
 v_note_id:=(v_base->>'note_id')::uuid;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_invoice_item from public.purchase_supplier_invoice_items where id=(v_item->>'invoice_item_id')::uuid and invoice_id=p_invoice_id;
  select * into v_po_item from public.purchase_order_items where id=v_invoice_item.purchase_order_item_id and sku_id=v_invoice_item.sku_id;
  insert into public.supplier_invoice_adjustment_note_items(adjustment_note_id,invoice_item_id,purchase_order_item_id,sku_id,
   product_name_snapshot,sku_code_snapshot,adjustment_quantity,unit_rate_paise,taxable_amount_paise,gst_rate,
   cgst_paise,sgst_paise,igst_paise,cess_paise,reason)
  values(v_note_id,v_invoice_item.id,v_po_item.id,v_invoice_item.sku_id,v_po_item.product_name_snapshot,v_po_item.sku_code_snapshot,
   (v_item->>'adjustment_quantity')::numeric,(v_item->>'unit_rate_paise')::bigint,(v_item->>'taxable_amount_paise')::bigint,
   (v_item->>'gst_rate')::numeric,coalesce((v_item->>'cgst_paise')::bigint,0),coalesce((v_item->>'sgst_paise')::bigint,0),
   coalesce((v_item->>'igst_paise')::bigint,0),coalesce((v_item->>'cess_paise')::bigint,0),left(btrim(v_item->>'reason'),500));
 end loop;
 return jsonb_build_object('note_id',v_note_id,'status','issued','total_amount_paise',v_lines_total+coalesce(p_round_off_paise,0),'line_count',jsonb_array_length(p_items));
end;
$$;
