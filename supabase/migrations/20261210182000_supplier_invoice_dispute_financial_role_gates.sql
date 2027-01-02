begin;

-- Dispute creation and supplier response are commercial/financial controls.
-- Require owner/admin authority on both sides, not merely workspace membership.
create or replace function private.open_lokli_supplier_invoice_dispute(p_invoice_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype; v_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'Add a clear dispute reason (at least 5 characters)'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id for update;
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')
  or not private.has_org_role(v_po.buyer_organization_id,array['owner','admin']::text[]) then
  raise exception 'Retailer owner or admin role required to raise an invoice dispute' using errcode='42501';
 end if;
 if v_invoice.payment_status='paid' then raise exception 'A fully settled invoice cannot be disputed in this workflow'; end if;
 if exists(select 1 from public.supplier_invoice_disputes d where d.invoice_id=v_invoice.id and d.status in ('open','supplier_responded','credit_note_pending')) then raise exception 'An active dispute already exists for this invoice'; end if;
 insert into public.supplier_invoice_disputes(invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,reason,raised_by)
 values(v_invoice.id,v_po.id,v_po.supplier_organization_id,v_po.buyer_organization_id,left(btrim(p_reason),2000),(select auth.uid())) returning id into v_id;
 update public.purchase_supplier_invoices set reconciliation_status='disputed',review_note=left('Dispute opened: '||btrim(p_reason),1000),reviewed_by=(select auth.uid()),reviewed_at=now() where id=v_invoice.id;
 return jsonb_build_object('dispute_id',v_id,'status','open');
end;
$$;

create or replace function private.respond_lokli_supplier_invoice_dispute(p_dispute_id uuid,p_response text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_disputes%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_response,'')))<5 then raise exception 'Add a meaningful supplier response (at least 5 characters)'; end if;
 select * into v from public.supplier_invoice_disputes where id=p_dispute_id for update;
 if not found then raise exception 'Dispute not found'; end if;
 if not private.is_lokli_org_member(v.supplier_organization_id,'supplier')
  or not private.has_org_role(v.supplier_organization_id,array['owner','admin']::text[]) then
  raise exception 'Supplier owner or admin role required to respond to an invoice dispute' using errcode='42501';
 end if;
 if v.status<>'open' then raise exception 'This dispute is not awaiting a supplier response'; end if;
 update public.supplier_invoice_disputes set status='supplier_responded',supplier_response=left(btrim(p_response),2000),responded_by=(select auth.uid()),responded_at=now(),updated_at=now() where id=v.id;
 return jsonb_build_object('dispute_id',v.id,'status','supplier_responded');
end;
$$;

create or replace function private.resolve_lokli_supplier_invoice_dispute(p_dispute_id uuid,p_outcome text,p_note text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_disputes%rowtype; v_invoice public.purchase_supplier_invoices%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_outcome not in ('payable','credit_note_pending') then raise exception 'Choose payable or credit note pending'; end if;
 if length(btrim(coalesce(p_note,'')))<5 then raise exception 'Add a resolution note (at least 5 characters)'; end if;
 -- Lock invoice before dispute, matching payment/open-dispute lock order.
 select i.* into v_invoice from public.purchase_supplier_invoices i
 join public.supplier_invoice_disputes d on d.invoice_id=i.id
 where d.id=p_dispute_id for update of i;
 if not found then raise exception 'Dispute not found'; end if;
 select * into v from public.supplier_invoice_disputes where id=p_dispute_id for update;
 if not private.is_lokli_org_member(v.buyer_organization_id,'retailer')
  or not private.has_org_role(v.buyer_organization_id,array['owner','admin']::text[]) then
  raise exception 'Retailer owner or admin role required to resolve an invoice dispute' using errcode='42501';
 end if;
 if v.status not in ('open','supplier_responded') then raise exception 'This dispute is not ready for resolution'; end if;
 update public.supplier_invoice_disputes set status=case when p_outcome='payable' then 'resolved_payable' else 'credit_note_pending' end,resolution_note=left(btrim(p_note),2000),resolved_by=(select auth.uid()),resolved_at=now(),updated_at=now() where id=v.id;
 if p_outcome='payable' then update public.purchase_supplier_invoices set reconciliation_status='accepted_with_variance',review_note=left('Dispute resolved payable: '||btrim(p_note),1000),reviewed_by=(select auth.uid()),reviewed_at=now() where id=v.invoice_id and reconciliation_status='disputed'; end if;
 return jsonb_build_object('dispute_id',v.id,'status',case when p_outcome='payable' then 'resolved_payable' else 'credit_note_pending' end);
end;
$$;

revoke all on function private.open_lokli_supplier_invoice_dispute(uuid,text) from public,anon,authenticated;
revoke all on function private.respond_lokli_supplier_invoice_dispute(uuid,text) from public,anon,authenticated;
revoke all on function private.resolve_lokli_supplier_invoice_dispute(uuid,text,text) from public,anon,authenticated;
revoke all on function public.open_lokli_supplier_invoice_dispute(uuid,text) from public,anon;
revoke all on function public.respond_lokli_supplier_invoice_dispute(uuid,text) from public,anon;
revoke all on function public.resolve_lokli_supplier_invoice_dispute(uuid,text,text) from public,anon;
grant execute on function public.open_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function public.respond_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function public.resolve_lokli_supplier_invoice_dispute(uuid,text,text) to authenticated;

commit;
