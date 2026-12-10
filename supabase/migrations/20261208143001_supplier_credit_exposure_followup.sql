create or replace function private.apply_lokli_trade_terms_to_purchase_order()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_terms public.supplier_retailer_trade_terms%rowtype;
  v_outstanding bigint:=0;
  v_po_exposure bigint:=0;
  v_new_exposure bigint:=0;
begin
  if tg_op='INSERT' then
    select * into v_terms
    from public.supplier_retailer_trade_terms t
    where t.supplier_organization_id=new.supplier_organization_id
      and t.retailer_organization_id=new.buyer_organization_id
      and t.status='accepted' and t.valid_from<=current_date
      and (t.valid_until is null or t.valid_until>=current_date)
    order by t.responded_at desc nulls last,t.created_at desc limit 1;
    if found then
      new.trade_terms_id:=v_terms.id;
      new.payment_mode_snapshot:=v_terms.payment_mode;
      new.credit_days_snapshot:=v_terms.credit_days;
      new.credit_limit_paise_snapshot:=v_terms.credit_limit_paise;
      new.cash_discount_percent_snapshot:=v_terms.cash_discount_percent;
      new.cash_discount_within_days_snapshot:=v_terms.cash_discount_within_days;
      new.trade_discount_percent_snapshot:=v_terms.trade_discount_percent;
      new.minimum_order_value_paise_snapshot:=v_terms.minimum_order_value_paise;
      new.freight_terms_snapshot:=v_terms.freight_terms;
      new.returns_policy_snapshot:=v_terms.returns_policy;
      v_new_exposure:=coalesce(new.grand_total_paise,new.subtotal_paise+coalesce(new.tax_total_paise,0));
      if v_new_exposure>0 then
        if v_new_exposure<coalesce(v_terms.minimum_order_value_paise,0) then
          raise exception 'Purchase order is below the accepted supplier minimum order value of % paise',v_terms.minimum_order_value_paise;
        end if;
        if v_terms.payment_mode='credit' then
          perform 1 from public.supplier_retailer_trade_terms where id=v_terms.id for update;
          select coalesce(sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)),0)::bigint
          into v_outstanding from public.purchase_supplier_invoices i
          join public.purchase_orders po on po.id=i.purchase_order_id
          where po.supplier_organization_id=new.supplier_organization_id and po.buyer_organization_id=new.buyer_organization_id;
          select coalesce(sum(greatest(po.grand_total_paise,po.subtotal_paise+coalesce(po.tax_total_paise,0))),0)::bigint
          into v_po_exposure from public.purchase_orders po
          where po.supplier_organization_id=new.supplier_organization_id and po.buyer_organization_id=new.buyer_organization_id
            and po.trade_terms_id=v_terms.id
            and po.status in ('pending_supplier_confirmation','confirmed','partially_dispatched','dispatched','partially_received','received')
            and not exists(select 1 from public.purchase_supplier_invoices i where i.purchase_order_id=po.id);
          if v_outstanding+v_po_exposure+v_new_exposure>v_terms.credit_limit_paise then
            raise exception 'Purchase order exceeds the accepted supplier credit limit. Outstanding invoices: %, uninvoiced committed POs: %, this PO: %, credit limit: % paise',v_outstanding,v_po_exposure,v_new_exposure,v_terms.credit_limit_paise;
          end if;
        end if;
      end if;
    end if;
  elsif tg_op='UPDATE'
    and (new.subtotal_paise is distinct from old.subtotal_paise
      or new.tax_total_paise is distinct from old.tax_total_paise
      or new.grand_total_paise is distinct from old.grand_total_paise)
    and new.trade_terms_id is not null then
    select * into v_terms from public.supplier_retailer_trade_terms where id=new.trade_terms_id for update;
    if found then
      v_new_exposure:=coalesce(new.grand_total_paise,new.subtotal_paise+coalesce(new.tax_total_paise,0));
      if v_new_exposure<coalesce(v_terms.minimum_order_value_paise,0) then
        raise exception 'Purchase order is below the accepted supplier minimum order value of % paise',v_terms.minimum_order_value_paise;
      end if;
      if v_terms.payment_mode='credit' then
        select coalesce(sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)),0)::bigint
        into v_outstanding from public.purchase_supplier_invoices i
        join public.purchase_orders po on po.id=i.purchase_order_id
        where po.supplier_organization_id=new.supplier_organization_id
          and po.buyer_organization_id=new.buyer_organization_id;
        select coalesce(sum(greatest(po.grand_total_paise,po.subtotal_paise+coalesce(po.tax_total_paise,0))),0)::bigint
        into v_po_exposure from public.purchase_orders po
        where po.supplier_organization_id=new.supplier_organization_id
          and po.buyer_organization_id=new.buyer_organization_id
          and po.id<>new.id and po.trade_terms_id=new.trade_terms_id
          and po.status in ('pending_supplier_confirmation','confirmed','partially_dispatched','dispatched','partially_received','received')
          and not exists(select 1 from public.purchase_supplier_invoices i where i.purchase_order_id=po.id);
        if v_outstanding+v_po_exposure+v_new_exposure>v_terms.credit_limit_paise then
          raise exception 'Purchase order exceeds the accepted supplier credit limit. Outstanding invoices: %, uninvoiced committed POs: %, this PO: %, credit limit: % paise',v_outstanding,v_po_exposure,v_new_exposure,v_terms.credit_limit_paise;
        end if;
      end if;
    end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists enforce_lokli_trade_terms_on_po_pricing on public.purchase_orders;
create trigger enforce_lokli_trade_terms_on_po_pricing
before update of subtotal_paise,tax_total_paise,grand_total_paise on public.purchase_orders
for each row execute function private.apply_lokli_trade_terms_to_purchase_order();
revoke all on function private.apply_lokli_trade_terms_to_purchase_order() from public,anon,authenticated;