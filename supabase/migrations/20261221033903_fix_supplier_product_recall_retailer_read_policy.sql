drop policy if exists supplier_product_recalls_party_read on public.supplier_product_recalls;
create policy supplier_product_recalls_party_read on public.supplier_product_recalls for select to authenticated
using (
  private.is_lokli_org_member(supplier_organization_id,'supplier')
  or exists (
    select 1
    from public.supplier_product_recall_lots as affected_lot
    where affected_lot.recall_id = supplier_product_recalls.id
      and private.is_lokli_org_member(affected_lot.organization_id,affected_lot.organization_type)
  )
);
