-- Read-only Company Admin procurement and fulfilment oversight for manufacturers.
-- Reuses the existing purchase-order, dispatch, invoice, payment and dispute records.
create or replace function public.get_lokli_company_admin_manufacturer_operations(
  p_manufacturer_organization_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.read']::text[])
  ) then
    raise exception 'Company Admin platform read permission required' using errcode = '42501';
  end if;

  if p_manufacturer_organization_id is null or not exists (
    select 1 from private.manufacturer_profiles mp
    where mp.organization_id = p_manufacturer_organization_id
  ) then
    raise exception 'Manufacturer organisation not found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'manufacturer_organization_id', p_manufacturer_organization_id,
    'summary', jsonb_build_object(
      'purchase_order_count', (select count(*)::int from public.purchase_orders po where po.supplier_organization_id = p_manufacturer_organization_id),
      'purchase_order_value_paise', (select coalesce(sum(po.grand_total_paise),0)::bigint from public.purchase_orders po where po.supplier_organization_id = p_manufacturer_organization_id),
      'invoice_count', (select count(*)::int from public.purchase_supplier_invoices i join public.purchase_orders po on po.id = i.purchase_order_id where po.supplier_organization_id = p_manufacturer_organization_id),
      'invoice_value_paise', (select coalesce(sum(i.invoice_total_paise),0)::bigint from public.purchase_supplier_invoices i join public.purchase_orders po on po.id = i.purchase_order_id where po.supplier_organization_id = p_manufacturer_organization_id),
      'paid_amount_paise', (select coalesce(sum(i.paid_amount_paise),0)::bigint from public.purchase_supplier_invoices i join public.purchase_orders po on po.id = i.purchase_order_id where po.supplier_organization_id = p_manufacturer_organization_id),
      'outstanding_amount_paise', (select coalesce(sum(greatest(i.invoice_total_paise - i.paid_amount_paise,0)),0)::bigint from public.purchase_supplier_invoices i join public.purchase_orders po on po.id = i.purchase_order_id where po.supplier_organization_id = p_manufacturer_organization_id),
      'open_dispute_count', (select count(*)::int from public.supplier_invoice_disputes d where d.supplier_organization_id = p_manufacturer_organization_id and d.status not in ('resolved','closed'))
    ),
    'purchase_orders', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (
        select po.id, po.po_number, po.status, po.buyer_name_snapshot, po.delivery_store_name_snapshot,
          po.expected_delivery_date, po.grand_total_paise, po.created_at, po.confirmed_at,
          po.dispatched_at, po.received_at,
          d.dispatch_number, d.supplier_invoice_number, d.transporter_name, d.lr_number, d.dispatched_at as latest_dispatch_at
        from public.purchase_orders po
        left join lateral (
          select pd.dispatch_number, pd.supplier_invoice_number, pd.transporter_name, pd.lr_number, pd.dispatched_at
          from public.purchase_order_dispatches pd
          where pd.purchase_order_id = po.id
          order by pd.dispatched_at desc
          limit 1
        ) d on true
        where po.supplier_organization_id = p_manufacturer_organization_id
        order by po.created_at desc
        limit 25
      ) x
    ), '[]'::jsonb),
    'invoices', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.submitted_at desc nulls last)
      from (
        select i.id, i.purchase_order_id, po.po_number, i.invoice_number, i.invoice_date,
          i.invoice_total_paise, i.paid_amount_paise, i.payment_status, i.reconciliation_status,
          i.due_date, i.submitted_at, i.reviewed_at, i.review_note
        from public.purchase_supplier_invoices i
        join public.purchase_orders po on po.id = i.purchase_order_id
        where po.supplier_organization_id = p_manufacturer_organization_id
        order by i.submitted_at desc nulls last
        limit 25
      ) x
    ), '[]'::jsonb),
    'disputes', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (
        select d.id, d.invoice_id, d.purchase_order_id, d.status, d.reason,
          d.supplier_response, d.resolution_note, d.created_at, d.responded_at, d.resolved_at
        from public.supplier_invoice_disputes d
        where d.supplier_organization_id = p_manufacturer_organization_id
        order by d.created_at desc
        limit 25
      ) x
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_lokli_company_admin_manufacturer_operations(uuid) from public, anon;
grant execute on function public.get_lokli_company_admin_manufacturer_operations(uuid) to authenticated;
