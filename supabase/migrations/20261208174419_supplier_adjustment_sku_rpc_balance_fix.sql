create or replace function private.create_lokli_supplier_adjustment_note_v2(
 p_invoice_id uuid,p_note_type text,p_note_number text,p_note_date date,p_reason text,
 p_document_reference text,p_round_off_paise bigint,p_items jsonb
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_base jsonb; v_note_id uuid; v_invoice public.purchase_supplier_invoices%rowtype;
 v_item jsonb; v_invoice_item public.purchase_supplier_invoice_items%rowtype;
 v_po_item public.purchase_order_items%rowtype;
 v_qty numeric; v_rate bigint; v_taxable bigint; v_cgst bigint; v_sgst bigint;
 v_igst bigint; v_cess bigint; v_gst numeric; v_reason text; v_reserved_qty numeric;
 v_taxable_sum bigint:=0; v_cgst_sum bigint:=0; v_sgst_sum bigint:=0;
 v_igst_sum bigint:=0; v_cess_sum bigint:=0; v_lines_total bigint:=0;
begin
 if jsonb_typeof(coalesce(p_items,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_items,'[]'::jsonb))=0 then
  raise exception 'Add at least one SKU line for a SKU-wise adjustment note';
 end if;
 if exists(select 1 from jsonb_array_elements(p_items) as e(value) group by value->>'invoice_item_id' having count(*)>1) then
  raise exception 'Use one adjustment row per invoice SKU line';
 end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 for v_item in select value from jsonb_array_elements(p_items)
 loop
  v_qty:=nullif(v_item->>'adjustment_quantity','')::numeric;
  v_rate:=nullif(v_item->>'unit_rate_paise','')::bigint;
  v_taxable:=nullif(v_item->>'taxable_amount_paise','')::bigint;
  v_cgst:=coalesce(nullif(v_item->>'cgst_paise','')::bigint,0);
  v_sgst:=coalesce(nullif(v_item->>'sgst_paise','')::bigint,0);
  v_igst:=coalesce(nullif(v_item->>'igst_paise','')::bigint,0);
  v_cess:=coalesce(nullif(v_item->>'cess_paise','')::bigint,0);
  v_gst:=nullif(v_item->>'gst_rate','')::numeric;
  v_reason:=left(btrim(coalesce(v_item->>'reason','')),500);
  if v_qty is null or v_qty<=0 or v_rate is null or v_rate<0 or v_taxable is null or v_taxable<0
   or v_gst is null or v_gst<0 or v_gst>100 or length(v_reason)<3 or least(v_cgst,v_sgst,v_igst,v_cess)<0 then
   raise exception 'Each SKU line needs valid quantity, rate, GST, values and reason';
  end if;
  if (v_cgst>0 or v_sgst>0) and v_igst>0 then raise exception 'A SKU line cannot contain both CGST/SGST and IGST'; end if;
  select * into v_invoice_item from public.purchase_supplier_invoice_items where id=(v_item->>'invoice_item_id')::uuid and invoice_id=p_invoice_id;
  if not found then raise exception 'SKU line does not belong to the selected supplier invoice'; end if;
  select * into v_po_item from public.purchase_order_items where id=v_invoice_item.purchase_order_item_id and sku_id=v_invoice_item.sku_id;
  if not found then raise exception 'Original purchase order SKU mapping was not found'; end if;
  select coalesce(sum(ai.adjustment_quantity),0) into v_reserved_qty
   from public.supplier_invoice_adjustment_note_items ai join public.supplier_invoice_adjustment_notes an on an.id=ai.adjustment_note_id
   where ai.invoice_item_id=v_invoice_item.id and an.status in ('issued','applied');
  if v_qty>v_invoice_item.invoiced_quantity-v_reserved_qty then
   raise exception 'Adjustment quantity exceeds the unreserved invoiced quantity for SKU %',v_po_item.sku_code_snapshot;
  end if;
  v_taxable_sum:=v_taxable_sum+v_taxable; v_cgst_sum:=v_cgst_sum+v_cgst;
  v_sgst_sum:=v_sgst_sum+v_sgst; v_igst_sum:=v_igst_sum+v_igst;
  v_cess_sum:=v_cess_sum+v_cess; v_lines_total:=v_lines_total+v_taxable+v_cgst+v_sgst+v_igst+v_cess;
 end loop;
 v_base:=private.create_lokli_supplier_adjustment_note(p_invoice_id,p_note_type,p_note_number,p_note_date,p_reason,p_document_reference,
  v_taxable_sum,v_cgst_sum,v_sgst_sum,v_igst_sum,v_cess_sum,coalesce(p_round_off_paise,0));
 v_note_id:=(v_base->>'note_id')::uuid;
 for v_item in select value from jsonb_array_elements(p_items)
 loop
  select * into v_invoice_item from public.purchase_supplier_invoice_items where id=(v_item->>'invoice_item_id')::uuid and invoice_id=p_invoice_id;
  select * into v_po_item from public.purchase_order_items where id=v_invoice_item.purchase_order_item_id and sku_id=v_invoice_item.sku_id;
  insert into public.supplier_invoice_adjustment_note_items(adjustment_note_id,invoice_item_id,purchase_order_item_id,sku_id,product_name_snapshot,sku_code_snapshot,
   adjustment_quantity,unit_rate_paise,taxable_amount_paise,gst_rate,cgst_paise,sgst_paise,igst_paise,cess_paise,reason)
  values(v_note_id,v_invoice_item.id,v_po_item.id,v_invoice_item.sku_id,v_po_item.product_name_snapshot,v_po_item.sku_code_snapshot,
   (v_item->>'adjustment_quantity')::numeric,(v_item->>'unit_rate_paise')::bigint,(v_item->>'taxable_amount_paise')::bigint,
   (v_item->>'gst_rate')::numeric,coalesce((v_item->>'cgst_paise')::bigint,0),coalesce((v_item->>'sgst_paise')::bigint,0),
   coalesce((v_item->>'igst_paise')::bigint,0),coalesce((v_item->>'cess_paise')::bigint,0),left(btrim(v_item->>'reason'),500));
 end loop;
 return jsonb_build_object('note_id',v_note_id,'status','issued','total_amount_paise',v_lines_total+coalesce(p_round_off_paise,0),'line_count',jsonb_array_length(p_items));
end;
$$;
revoke all on function private.create_lokli_supplier_adjustment_note_v2(uuid,text,text,date,text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function private.create_lokli_supplier_adjustment_note_v2(uuid,text,text,date,text,text,bigint,jsonb) to authenticated;
create or replace function public.create_lokli_supplier_adjustment_note_v2(
 p_invoice_id uuid,p_note_type text,p_note_number text,p_note_date date,p_reason text,p_document_reference text,p_round_off_paise bigint,p_items jsonb
) returns jsonb language sql security invoker set search_path='' as $$
 select private.create_lokli_supplier_adjustment_note_v2(p_invoice_id,p_note_type,p_note_number,p_note_date,p_reason,p_document_reference,p_round_off_paise,p_items);
$$;
revoke all on function public.create_lokli_supplier_adjustment_note_v2(uuid,text,text,date,text,text,bigint,jsonb) from public,anon;
grant execute on function public.create_lokli_supplier_adjustment_note_v2(uuid,text,text,date,text,text,bigint,jsonb) to authenticated;
grant select on public.supplier_invoice_adjustment_note_items to authenticated;
