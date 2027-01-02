create or replace function public.get_lokli_company_admin_supplier_directory(
  p_query text default null,
  p_status text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_query text := nullif(btrim(coalesce(p_query,'')),'');
  v_status text := nullif(lower(btrim(coalesce(p_status,''))),'');
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not private.has_platform_dispute_permission(v_actor,'platform.read') then
    raise exception 'Company Admin platform read permission required' using errcode='42501';
  end if;
  if v_status is not null and v_status not in ('pending','active','suspended') then
    raise exception 'Invalid supplier status filter' using errcode='22023';
  end if;

  with supplier_base as (
    select o.id,o.name,o.legal_name,o.gstin,o.status,o.created_at,o.updated_at
    from public.organizations o
    where lower(o.organization_type)='supplier'
      and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
      and (v_status is null or lower(o.status)=v_status)
      and (v_query is null or
        o.name ilike '%'||v_query||'%' or coalesce(o.legal_name,'') ilike '%'||v_query||'%' or
        coalesce(o.gstin,'') ilike '%'||v_query||'%' or exists(
          select 1 from public.retailer_supplier_relationships rel
          join public.organizations buyer on buyer.id=rel.buyer_organization_id
          where rel.supplier_organization_id=o.id and buyer.name ilike '%'||v_query||'%'
        ))
  ), supplier_metrics as (
    select s.*,
      (select count(*)::int from public.retailer_supplier_relationships rel where rel.supplier_organization_id=s.id) as retailer_relationship_count,
      (select count(*)::int from public.retailer_supplier_relationships rel where rel.supplier_organization_id=s.id and rel.is_active) as active_retailer_relationship_count,
      (select count(*)::int from public.supplier_login_accounts sla where sla.organization_id=s.id and sla.status='active') as active_login_count,
      (select count(*)::int from public.supplier_login_accounts sla where sla.organization_id=s.id and sla.status='suspended') as suspended_login_count,
      (select count(*)::int from public.purchase_orders po where po.supplier_organization_id=s.id) as purchase_order_count,
      (select coalesce(sum(po.grand_total_paise),0)::bigint from public.purchase_orders po where po.supplier_organization_id=s.id) as purchase_order_value_paise,
      (select count(*)::int from public.purchase_orders po where po.supplier_organization_id=s.id and po.status in ('pending_supplier_confirmation','confirmed','partially_dispatched','dispatched','partially_received')) as open_purchase_order_count,
      (select count(*)::int from public.purchase_order_dispatches d join public.purchase_orders po on po.id=d.purchase_order_id where po.supplier_organization_id=s.id) as dispatch_count,
      (select count(*)::int from public.purchase_goods_receipts gr join public.purchase_orders po on po.id=gr.purchase_order_id where po.supplier_organization_id=s.id) as grn_count,
      (select count(*)::int from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=s.id) as invoice_count,
      (select coalesce(sum(i.invoice_total_paise),0)::bigint from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=s.id) as invoiced_amount_paise,
      (select coalesce(sum(i.paid_amount_paise),0)::bigint from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=s.id) as paid_amount_paise,
      (select count(*)::int from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=s.id and i.payment_status not in ('paid','settled') and i.due_date<current_date) as overdue_invoice_count,
      (select count(*)::int from public.supplier_invoice_disputes d where d.supplier_organization_id=s.id and d.status not in ('resolved','closed')) as open_invoice_dispute_count,
      (select count(*)::int from public.supplier_retailer_trade_terms t where t.supplier_organization_id=s.id and t.status='pending') as pending_trade_terms_count,
      (select max(po.created_at) from public.purchase_orders po where po.supplier_organization_id=s.id) as last_purchase_order_at
    from supplier_base s
  ), summary as (
    select count(*)::int total_suppliers,
      count(*) filter(where status='active')::int active_suppliers,
      count(*) filter(where status='pending')::int pending_suppliers,
      count(*) filter(where status='suspended')::int suspended_suppliers,
      coalesce(sum(retailer_relationship_count),0)::int retailer_relationships,
      coalesce(sum(purchase_order_count),0)::int purchase_orders,
      coalesce(sum(purchase_order_value_paise),0)::bigint purchase_order_value_paise,
      coalesce(sum(invoice_count),0)::int invoices,
      coalesce(sum(greatest(invoiced_amount_paise-paid_amount_paise,0)),0)::bigint outstanding_amount_paise,
      coalesce(sum(overdue_invoice_count),0)::int overdue_invoices,
      coalesce(sum(open_invoice_dispute_count),0)::int open_invoice_disputes
    from supplier_metrics
  )
  select jsonb_build_object(
    'summary',(select to_jsonb(summary) from summary),
    'total_filtered',(select count(*)::int from supplier_metrics),
    'suppliers',coalesce((
      select jsonb_agg(to_jsonb(page_row) order by page_row.created_at desc)
      from (
        select s.*,
          greatest(s.invoiced_amount_paise-s.paid_amount_paise,0)::bigint as outstanding_amount_paise,
          coalesce((
            select jsonb_agg(jsonb_build_object(
              'organization_id',buyer.id,'name',buyer.name,'status',buyer.status,
              'is_active',rel.is_active,'is_preferred',rel.is_preferred
            ) order by buyer.name)
            from public.retailer_supplier_relationships rel
            join public.organizations buyer on buyer.id=rel.buyer_organization_id
            where rel.supplier_organization_id=s.id
          ),'[]'::jsonb) as retailers
        from supplier_metrics s
        order by s.created_at desc,s.name
        limit greatest(1,least(coalesce(p_limit,50),100))
        offset greatest(coalesce(p_offset,0),0)
      ) page_row
    ),'[]'::jsonb),
    'alerts',coalesce((
      select jsonb_agg(alert_row order by alert_row->>'priority',alert_row->>'supplier_name')
      from (
        select jsonb_build_object('supplier_id',s.id,'supplier_name',s.name,'alert_type','onboarding_pending','priority','1','detail','Supplier onboarding requires review') alert_row
        from supplier_metrics s where s.status='pending'
        union all
        select jsonb_build_object('supplier_id',s.id,'supplier_name',s.name,'alert_type','overdue_invoice','priority','2','detail',s.overdue_invoice_count||' overdue invoice(s)') 
        from supplier_metrics s where s.overdue_invoice_count>0
        union all
        select jsonb_build_object('supplier_id',s.id,'supplier_name',s.name,'alert_type','invoice_dispute','priority','3','detail',s.open_invoice_dispute_count||' open invoice dispute(s)')
        from supplier_metrics s where s.open_invoice_dispute_count>0
      ) alerts
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_company_admin_supplier_directory(text,text,integer,integer) from public,anon;
grant execute on function public.get_lokli_company_admin_supplier_directory(text,text,integer,integer) to authenticated;

create or replace function public.admin_set_lokli_supplier_status(
  p_supplier_organization_id uuid,
  p_status text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before public.organizations%rowtype;
  v_after public.organizations%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then
    raise exception 'Supplier management permission required' using errcode='42501';
  end if;
  if p_supplier_organization_id is null or p_status not in ('pending','active','suspended')
     or length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>1000 then
    raise exception 'Supplier, valid status and a reason of 5 to 1000 characters are required' using errcode='22023';
  end if;

  select * into v_before from public.organizations o
  where o.id=p_supplier_organization_id and lower(o.organization_type)='supplier'
    and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
  for update;
  if not found then raise exception 'Supplier organisation not found' using errcode='P0002'; end if;

  update public.organizations set status=p_status,updated_at=now()
  where id=p_supplier_organization_id returning * into v_after;

  update public.supplier_login_accounts
  set status=case when p_status='active' then 'active' else 'suspended' end
  where organization_id=p_supplier_organization_id;

  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.supplier.status_changed',btrim(p_reason),
    jsonb_build_object('organization_id',v_before.id,'name',v_before.name,'status',v_before.status),
    jsonb_build_object('organization_id',v_after.id,'name',v_after.name,'status',v_after.status));

  return jsonb_build_object('id',v_after.id,'status',v_after.status);
end;
$function$;

revoke all on function public.admin_set_lokli_supplier_status(uuid,text,text) from public,anon;
grant execute on function public.admin_set_lokli_supplier_status(uuid,text,text) to authenticated;
