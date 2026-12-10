create or replace function private.review_lokli_supplier_tax_invoice(p_invoice_id uuid,p_action text,p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
  v_invoice public.purchase_supplier_invoices%rowtype;
  v_po public.purchase_orders%rowtype;
  v_flags text[];
  v_item record;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_action not in ('accept','dispute') then raise exception 'Review action must be accept or dispute'; end if;
  if p_action='dispute' and length(btrim(coalesce(p_note,'')))=0 then raise exception 'Add a reason before disputing the supplier invoice'; end if;
  select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
  if not found then raise exception 'Supplier invoice not found'; end if;
  select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id for update;
  if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then
    raise exception 'Buying retailer organisation access required' using errcode='42501';
  end if;
  if v_invoice.reconciliation_status<>'pending_review' then raise exception 'This supplier invoice has already been reviewed'; end if;
  v_flags:=v_invoice.reconciliation_flags;
  for v_item in
    select ii.purchase_order_item_id,ii.invoiced_quantity,
      coalesce(sum(ri.quantity_accepted),0) accepted_quantity,
      coalesce(sum(ri.quantity_received),0) received_quantity
    from public.purchase_supplier_invoice_items ii
    left join public.purchase_goods_receipt_items ri on ri.dispatch_item_id=ii.dispatch_item_id
    where ii.invoice_id=v_invoice.id
    group by ii.purchase_order_item_id,ii.invoiced_quantity
  loop
    if v_item.received_quantity < v_item.invoiced_quantity then
      v_flags:=array_append(v_flags,'received_quantity_below_invoice_quantity:'||v_item.purchase_order_item_id::text);
    end if;
    if v_item.accepted_quantity < v_item.invoiced_quantity then
      v_flags:=array_append(v_flags,'accepted_quantity_below_invoice_quantity:'||v_item.purchase_order_item_id::text);
    end if;
  end loop;
  update public.purchase_supplier_invoices set
    reconciliation_flags=(select coalesce(array_agg(distinct f), '{}') from unnest(v_flags) f),
    reconciliation_status=case when p_action='dispute' then 'disputed'
      when cardinality(v_flags)>0 then 'accepted_with_variance' else 'matched' end,
    review_note=left(coalesce(p_note,''),1000),
    reviewed_by=(select auth.uid()),reviewed_at=now()
  where id=v_invoice.id;
  return jsonb_build_object('invoice_id',v_invoice.id,'status',
    case when p_action='dispute' then 'disputed' when cardinality(v_flags)>0 then 'accepted_with_variance' else 'matched' end,
    'reconciliation_flags',to_jsonb(v_flags));
end;
$$;
create or replace function public.review_lokli_supplier_tax_invoice(p_invoice_id uuid,p_action text,p_note text default null)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.review_lokli_supplier_tax_invoice(p_invoice_id,p_action,p_note); $$;
revoke all on function private.review_lokli_supplier_tax_invoice(uuid,text,text) from public,anon,authenticated;
grant execute on function private.review_lokli_supplier_tax_invoice(uuid,text,text) to authenticated;
revoke all on function public.review_lokli_supplier_tax_invoice(uuid,text,text) from public,anon;
grant execute on function public.review_lokli_supplier_tax_invoice(uuid,text,text) to authenticated;
