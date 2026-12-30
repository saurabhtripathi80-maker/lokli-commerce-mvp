-- Supplier directory v2: territory and supplier-product discovery.
alter table public.supplier_onboarding_details
  add column if not exists area text;

create index if not exists supplier_onboarding_details_area_state_idx
  on public.supplier_onboarding_details (lower(coalesce(area, city, '')), lower(coalesce(state, '')));
create index if not exists supplier_product_catalogue_mappings_supplier_idx
  on public.supplier_product_catalogue_mappings (supplier_organization_id, status, created_at desc);
create index if not exists supplier_product_catalogue_mappings_product_idx
  on public.supplier_product_catalogue_mappings (lokli_product_id);

create or replace function public.get_lokli_company_admin_supplier_directory(
  p_query text default null,
  p_status text default null,
  p_area text default null,
  p_state text default null,
  p_product text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_actor uuid := auth.uid();
  v_query text := nullif(btrim(coalesce(p_query,'')),'');
  v_status text := nullif(lower(btrim(coalesce(p_status,''))),'');
  v_area text := nullif(btrim(coalesce(p_area,'')),'');
  v_state text := nullif(btrim(coalesce(p_state,'')),'');
  v_product text := nullif(btrim(coalesce(p_product,'')),'');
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
    select
      o.id,o.name,o.legal_name,o.gstin,o.status,o.created_at,o.updated_at,
      coalesce(sod.business_type,'distributor_supplier') as business_type,
      coalesce(sod.connection_model,'admin_assigned') as connection_model,
      coalesce(sod.dispatch_responsibility,'self_dispatch') as dispatch_responsibility,
      sod.area,sod.city,sod.state,sod.postal_code,sod.address,
      sod.contact_name,sod.contact_email,sod.contact_phone
    from public.organizations o
    left join public.supplier_onboarding_details sod on sod.organization_id=o.id
    where lower(o.organization_type)='supplier'
      and (
        not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
        or exists(select 1 from public.supplier_onboarding_details sod2 where sod2.organization_id=o.id and sod2.business_type='manufacturer_distributor')
      )
      and (v_status is null or lower(o.status)=v_status)
      and (
        v_query is null
        or o.name ilike '%'||v_query||'%'
        or coalesce(o.legal_name,'') ilike '%'||v_query||'%'
        or coalesce(o.gstin,'') ilike '%'||v_query||'%'
        or coalesce(sod.contact_name,'') ilike '%'||v_query||'%'
        or coalesce(sod.contact_email,'') ilike '%'||v_query||'%'
        or coalesce(sod.contact_phone,'') ilike '%'||v_query||'%'
        or exists(
          select 1 from public.retailer_supplier_relationships rel
          join public.organizations buyer on buyer.id=rel.buyer_organization_id
          where rel.supplier_organization_id=o.id and buyer.name ilike '%'||v_query||'%'
        )
        or exists(
          select 1
          from public.supplier_product_catalogue_mappings spm
          left join public.products p on p.id=spm.lokli_product_id
          left join public.product_categories pc on pc.id=p.category_id
          where spm.supplier_organization_id=o.id
            and concat_ws(' ',spm.supplier_product_name,spm.supplier_sku,p.title,p.brand_name,pc.name) ilike '%'||v_query||'%'
        )
      )
      and (
        v_area is null
        or coalesce(sod.area,sod.city,'') ilike '%'||v_area||'%'
        or coalesce(sod.address,'') ilike '%'||v_area||'%'
        or coalesce(sod.postal_code,'') ilike '%'||v_area||'%'
      )
      and (v_state is null or coalesce(sod.state,'') ilike '%'||v_state||'%')
      and (
        v_product is null
        or exists(
          select 1
          from public.supplier_product_catalogue_mappings spm
          left join public.products p on p.id=spm.lokli_product_id
          left join public.product_categories pc on pc.id=p.category_id
          where spm.supplier_organization_id=o.id
            and concat_ws(' ',spm.supplier_product_name,spm.supplier_sku,p.title,p.brand_name,pc.name) ilike '%'||v_product||'%'
        )
      )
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
      (select max(po.created_at) from public.purchase_orders po where po.supplier_organization_id=s.id) as last_purchase_order_at,
      (select count(*)::int from public.supplier_product_catalogue_mappings spm where spm.supplier_organization_id=s.id) as mapped_product_count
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
    'available_areas',coalesce((
      select jsonb_agg(area_value order by area_value)
      from (
        select distinct coalesce(nullif(btrim(area),''),nullif(btrim(city),'')) area_value
        from public.supplier_onboarding_details
        where coalesce(nullif(btrim(area),''),nullif(btrim(city),'')) is not null
      ) areas
    ),'[]'::jsonb),
    'available_states',coalesce((
      select jsonb_agg(state_value order by state_value)
      from (select distinct nullif(btrim(state),'') state_value from public.supplier_onboarding_details where nullif(btrim(state),'') is not null) states
    ),'[]'::jsonb),
    'suppliers',coalesce((
      select jsonb_agg(to_jsonb(page_row) order by page_row.created_at desc,page_row.name)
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
          ),'[]'::jsonb) as retailers,
          coalesce((
            select jsonb_agg(jsonb_build_object(
              'mapping_id',spm.id,'supplier_product_name',spm.supplier_product_name,
              'supplier_sku',spm.supplier_sku,'product_id',p.id,
              'product_name',coalesce(p.title,spm.supplier_product_name),
              'brand_name',p.brand_name,'category_name',pc.name,'status',spm.status
            ) order by coalesce(p.title,spm.supplier_product_name))
            from public.supplier_product_catalogue_mappings spm
            left join public.products p on p.id=spm.lokli_product_id
            left join public.product_categories pc on pc.id=p.category_id
            where spm.supplier_organization_id=s.id
          ),'[]'::jsonb) as products
        from supplier_metrics s
        order by s.created_at desc,s.name
        limit greatest(1,least(coalesce(p_limit,25),100))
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

revoke all on function public.get_lokli_company_admin_supplier_directory(text,text,text,text,text,integer,integer) from public,anon;
grant execute on function public.get_lokli_company_admin_supplier_directory(text,text,text,text,text,integer,integer) to authenticated;
