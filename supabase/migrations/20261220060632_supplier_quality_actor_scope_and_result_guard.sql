drop function if exists public.record_lokli_supplier_grn_quality_check(uuid,text,text,numeric,numeric,numeric,text,text);
create or replace function public.record_lokli_supplier_grn_quality_check(
 p_goods_receipt_item_id uuid,p_actor_organization_id uuid,p_check_type text,p_outcome text,p_checked_quantity numeric,
 p_passed_quantity numeric,p_failed_quantity numeric,p_findings text,p_evidence_reference text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_item public.purchase_goods_receipt_items%rowtype;v_receipt public.purchase_goods_receipts%rowtype;v_po public.purchase_orders%rowtype;
 v_actor_org uuid;v_actor_type text;v_id uuid;v_passed numeric:=coalesce(p_passed_quantity,0);v_failed numeric:=coalesce(p_failed_quantity,0);
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_item from public.purchase_goods_receipt_items where id=p_goods_receipt_item_id;
 if not found then raise exception 'GRN item not found'; end if;
 select * into v_receipt from public.purchase_goods_receipts where id=v_item.goods_receipt_id;
 select * into v_po from public.purchase_orders where id=v_receipt.purchase_order_id;
 if p_actor_organization_id=v_po.supplier_organization_id and private.is_lokli_org_member(p_actor_organization_id,'supplier') then v_actor_org:=p_actor_organization_id;v_actor_type:='supplier';
 elsif p_actor_organization_id=v_po.buyer_organization_id and private.is_lokli_org_member(p_actor_organization_id,'retailer') then v_actor_org:=p_actor_organization_id;v_actor_type:='retailer';
 else raise exception 'Selected workspace organisation is not a party to this purchase order' using errcode='42501'; end if;
 if p_check_type not in ('visual','quantity','temperature','expiry','packaging','documents','lab_test','other')
  or p_outcome not in ('pass','hold','fail') or p_checked_quantity is null or p_checked_quantity<=0 or p_checked_quantity>v_item.quantity_received
  or v_passed<0 or v_failed<0 or v_passed+v_failed>p_checked_quantity
  or p_findings is null or length(btrim(p_findings)) not between 3 and 2000 then raise exception 'Enter valid inspection type, outcome, quantities and findings'; end if;
 if p_outcome='pass' and (v_passed<>p_checked_quantity or v_failed<>0) then raise exception 'A pass result must account for the full checked quantity'; end if;
 if p_outcome='fail' and v_failed<=0 then raise exception 'A failed inspection must include a failed quantity'; end if;
 insert into public.supplier_grn_quality_checks(goods_receipt_item_id,purchase_order_id,supplier_organization_id,buyer_organization_id,check_type,outcome,checked_quantity,passed_quantity,failed_quantity,findings,evidence_reference,checked_by_organization_id,checked_by_organization_type,checked_by)
 values(v_item.id,v_po.id,v_po.supplier_organization_id,v_po.buyer_organization_id,p_check_type,p_outcome,p_checked_quantity,v_passed,v_failed,btrim(p_findings),nullif(btrim(p_evidence_reference),''),v_actor_org,v_actor_type,auth.uid())
 returning id into v_id;
 return v_id;
end;
$function$;
revoke all on function public.record_lokli_supplier_grn_quality_check(uuid,uuid,text,text,numeric,numeric,numeric,text,text) from public,anon;
grant execute on function public.record_lokli_supplier_grn_quality_check(uuid,uuid,text,text,numeric,numeric,numeric,text,text) to authenticated;
