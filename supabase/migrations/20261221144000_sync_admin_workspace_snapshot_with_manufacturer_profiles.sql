-- Use the active manufacturer profile model in the Company Admin workspace snapshot.
CREATE OR REPLACE FUNCTION public.get_lokli_company_admin_workspace_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 select jsonb_build_object(
  'products',coalesce((select jsonb_agg(to_jsonb(p_row) order by p_row.created_at desc) from (
   select p.id,p.title,p.brand_name,p.status,p.owner_store_id,c.name as category_name,p.created_at,(select count(*)::int from public.product_skus sku where sku.product_id=p.id) as sku_count
   from public.products p left join public.product_categories c on c.id=p.category_id order by p.created_at desc limit 100) p_row),'[]'::jsonb),
  'stores',coalesce((select jsonb_agg(to_jsonb(s_row) order by s_row.created_at desc) from (
   select s.id,s.name,s.store_code,s.locality,s.city,s.state,s.postal_code,s.status,s.created_at,o.name as organization_name
   from public.stores s left join public.organizations o on o.id=s.organization_id order by s.created_at desc limit 100) s_row),'[]'::jsonb),
  'suppliers',coalesce((select jsonb_agg(to_jsonb(s_row) order by s_row.created_at desc) from (
   select o.id,o.name,o.legal_name,o.status,o.created_at,
    (select count(*)::int from public.retailer_supplier_relationships rel where rel.supplier_organization_id=o.id) as retailer_relationship_count,
    (select count(*)::int from public.supplier_login_accounts sla where sla.organization_id=o.id and sla.status='active') as active_login_count
   from public.organizations o where lower(o.organization_type)='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
   order by o.created_at desc limit 100) s_row),'[]'::jsonb),
  'manufacturers',coalesce((select jsonb_agg(to_jsonb(m_row) order by m_row.created_at desc) from (
   select o.id,o.name,o.legal_name,o.status,o.gstin,mp.brand_name,mp.onboarding_status,mp.delivery_frequency,mp.payment_mode,mp.credit_days,mp.is_lokli_promoted,mp.created_at
   from private.manufacturer_profiles mp join public.organizations o on o.id=mp.organization_id order by mp.created_at desc limit 100) m_row),'[]'::jsonb),
  'promotions',coalesce((select jsonb_agg(to_jsonb(campaign_row) order by campaign_row.created_at desc) from (
   select mg.id,mg.title,mg.status,mg.starts_at,mg.ends_at,mg.created_at,'retailer_group_buy'::text as campaign_type,st.name as owner_name
   from public.market_group_buy_campaigns mg left join public.stores st on st.id=mg.store_id
   union all select sg.id,sg.title,sg.status,sg.starts_at,sg.ends_at,sg.created_at,'supplier_group_buy'::text as campaign_type,coalesce(sg.supplier_name,org.name) as owner_name
   from public.supplier_group_buy_campaigns sg left join public.organizations org on org.id=sg.supplier_organization_id) campaign_row limit 100),'[]'::jsonb),
  'counts',jsonb_build_object('products',(select count(*)::int from public.products),'stores',(select count(*)::int from public.stores),
   'suppliers',(select count(*)::int from public.organizations o where lower(o.organization_type)='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)),
   'manufacturers',(select count(*)::int from private.manufacturer_profiles),
   'promotions',(select (select count(*) from public.market_group_buy_campaigns)+(select count(*) from public.supplier_group_buy_campaigns)),
   'open_disputes',(select count(*)::int from private.platform_disputes where status not in ('resolved','closed'))),
  'alerts',coalesce((select jsonb_agg(to_jsonb(alert_row) order by alert_row.created_at desc) from (
   select d.id,d.case_number as reference,d.subject as title,d.status,'dispute'::text as alert_type,d.created_at from private.platform_disputes d where d.status not in ('resolved','closed')
   union all select o.id,o.id::text as reference,o.name as title,o.status,'supplier_onboarding'::text as alert_type,o.created_at from public.organizations o
    where lower(o.organization_type)='supplier' and lower(o.status) in ('pending','review') and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
   union all select mp.organization_id,mp.organization_id::text,mp.brand_name,mp.onboarding_status,'manufacturer_onboarding'::text,mp.created_at
    from private.manufacturer_profiles mp where mp.onboarding_status in ('pending','suspended')) alert_row limit 30),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;$function$

