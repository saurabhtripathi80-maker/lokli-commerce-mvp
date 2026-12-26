-- Admin approval and lifecycle governance for existing retailer/supplier group-buy campaigns.
alter table public.market_group_buy_campaigns drop constraint if exists market_group_buy_campaigns_status_check;
alter table public.market_group_buy_campaigns add constraint market_group_buy_campaigns_status_check check (status = any(array['draft','scheduled','active','paused','completed','cancelled']::text[]));
alter table public.supplier_group_buy_campaigns drop constraint if exists supplier_group_buy_campaigns_status_check;
alter table public.supplier_group_buy_campaigns add constraint supplier_group_buy_campaigns_status_check check (status = any(array['draft','scheduled','active','paused','completed','cancelled']::text[]));

create table if not exists private.company_admin_promotion_reviews (
 id uuid primary key default gen_random_uuid(),
 promotion_type text not null check (promotion_type in ('retailer_group_buy','supplier_group_buy')),
 promotion_id uuid not null,
 review_status text not null default 'pending' check (review_status in ('pending','approved','rejected','cancelled')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 review_reason text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(promotion_type,promotion_id),
 check (review_reason is null or char_length(btrim(review_reason)) between 5 and 500)
);
revoke all on private.company_admin_promotion_reviews from public,anon,authenticated;

create or replace function private.create_lokli_market_group_buy_campaign(
 p_store_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid; v_category uuid; v_type text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_store_permission(p_store_id,'offers.manage') then raise exception 'Store offer permission required' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then
  raise exception 'Valid campaign title, dates and at least one product/category are required' using errcode='22023';
 end if;
 insert into public.market_group_buy_campaigns(store_id,title,description,starts_at,ends_at,status,created_by)
 values(p_store_id,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,'draft',auth.uid()) returning id into v_campaign_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_type:=v_item->>'selection_type'; v_sku:=nullif(v_item->>'sku_id','')::uuid; v_category:=nullif(v_item->>'category_id','')::uuid;
  if v_type='product' then
   if v_sku is null or v_category is not null or not exists(select 1 from public.store_product_offers o join public.product_skus s on s.id=o.sku_id where o.store_id=p_store_id and o.sku_id=v_sku and o.status='published' and o.available_for_sale and s.status='active') then
    raise exception 'Product must be an active published offer in this store';
   end if;
  elsif v_type='category' then
   if v_category is null or v_sku is not null or not exists(select 1 from public.product_categories c where c.id=v_category and c.is_active) then raise exception 'Select a valid active product category'; end if;
  else raise exception 'Selection type must be product or category'; end if;
  insert into public.market_group_buy_items(campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity)
  values(v_campaign_id,v_type,v_sku,v_category,(v_item->>'discount_percent')::numeric,(v_item->>'max_quantity_per_customer')::numeric,nullif(v_item->>'max_total_quantity','')::numeric);
 end loop;
 insert into private.company_admin_promotion_reviews(promotion_type,promotion_id,review_status) values('retailer_group_buy',v_campaign_id,'pending');
 return v_campaign_id;
end;
$function$;

create or replace function private.create_lokli_supplier_group_buy_campaign(
 p_supplier_organization_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid; v_supplier_name text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_lokli_org_member(p_supplier_organization_id,'supplier') then raise exception 'Active supplier organization membership required' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid campaign title, dates and at least one SKU are required'; end if;
 select name into v_supplier_name from public.organizations where id=p_supplier_organization_id and organization_type='supplier' and status='active';
 if v_supplier_name is null then raise exception 'Active supplier organisation not found'; end if;
 insert into public.supplier_group_buy_campaigns(supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status,created_by)
 values(p_supplier_organization_id,v_supplier_name,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,'draft',auth.uid()) returning id into v_campaign_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_sku:=(v_item->>'sku_id')::uuid;
  if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
  insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
  values(v_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
 end loop;
 insert into private.company_admin_promotion_reviews(promotion_type,promotion_id,review_status) values('supplier_group_buy',v_campaign_id,'pending');
 return v_campaign_id;
end;
$function$;

create or replace function public.manage_lokli_company_admin_group_buy_lifecycle(
 p_promotion_type text,p_promotion_id uuid,p_action text,p_reason text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid(); v_before jsonb; v_after jsonb; v_status text; v_starts timestamptz; v_ends timestamptz;
 v_review private.company_admin_promotion_reviews%rowtype; v_table text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin promotion management permission required' using errcode='42501'; end if;
 if p_promotion_type not in ('retailer_group_buy','supplier_group_buy') or p_promotion_id is null or p_action not in ('approve','pause','resume','reject','cancel') then raise exception 'Unsupported group-buy lifecycle action' using errcode='22023'; end if;
 if p_reason is null or char_length(btrim(p_reason))<5 or char_length(btrim(p_reason))>500 then raise exception 'Provide a reason between 5 and 500 characters' using errcode='22023'; end if;
 if p_promotion_type='retailer_group_buy' then
  select jsonb_build_object('id',id,'status',status,'starts_at',starts_at,'ends_at',ends_at),status,starts_at,ends_at into v_before,v_status,v_starts,v_ends from public.market_group_buy_campaigns where id=p_promotion_id for update;
 else
  select jsonb_build_object('id',id,'status',status,'starts_at',starts_at,'ends_at',ends_at),status,starts_at,ends_at into v_before,v_status,v_starts,v_ends from public.supplier_group_buy_campaigns where id=p_promotion_id for update;
 end if;
 if v_status is null then raise exception 'Group-buy campaign not found' using errcode='P0002'; end if;
 select * into v_review from private.company_admin_promotion_reviews where promotion_type=p_promotion_type and promotion_id=p_promotion_id for update;
 if not found and p_action in ('approve','reject') then raise exception 'Campaign has no pending Admin review record'; end if;
 if p_action='approve' then
  if v_status<>'draft' or v_review.review_status<>'pending' then raise exception 'Only pending draft campaigns can be approved'; end if;
  v_status:=case when v_starts>now() then 'scheduled' else 'active' end;
  update private.company_admin_promotion_reviews set review_status='approved',reviewed_at=now(),reviewed_by=v_actor,review_reason=btrim(p_reason),updated_at=now() where promotion_type=p_promotion_type and promotion_id=p_promotion_id;
 elsif p_action='reject' then
  if v_status<>'draft' or v_review.review_status<>'pending' then raise exception 'Only pending draft campaigns can be rejected'; end if;
  v_status:='cancelled';
  update private.company_admin_promotion_reviews set review_status='rejected',reviewed_at=now(),reviewed_by=v_actor,review_reason=btrim(p_reason),updated_at=now() where promotion_type=p_promotion_type and promotion_id=p_promotion_id;
 elsif p_action='pause' then
  if v_status not in ('active','scheduled') then raise exception 'Only active or scheduled campaigns can be paused'; end if; v_status:='paused';
 elsif p_action='resume' then
  if v_status<>'paused' then raise exception 'Only paused campaigns can be resumed'; end if; v_status:=case when v_starts>now() then 'scheduled' else 'active' end;
 else
  if v_status in ('completed','cancelled') then raise exception 'Completed or cancelled campaigns cannot be cancelled again'; end if; v_status:='cancelled';
  update private.company_admin_promotion_reviews set review_status='cancelled',reviewed_at=now(),reviewed_by=v_actor,review_reason=btrim(p_reason),updated_at=now() where promotion_type=p_promotion_type and promotion_id=p_promotion_id;
 end if;
 if p_promotion_type='retailer_group_buy' then update public.market_group_buy_campaigns set status=v_status,updated_at=now() where id=p_promotion_id returning jsonb_build_object('id',id,'status',status,'starts_at',starts_at,'ends_at',ends_at) into v_after;
 else update public.supplier_group_buy_campaigns set status=v_status,updated_at=now() where id=p_promotion_id returning jsonb_build_object('id',id,'status',status,'starts_at',starts_at,'ends_at',ends_at) into v_after; end if;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state) values(v_actor,null,'company_admin.promotion.group_buy.'||p_action||'.'||p_promotion_type,btrim(p_reason),v_before,v_after);
 return jsonb_build_object('promotion_type',p_promotion_type,'promotion_id',p_promotion_id,'action',p_action,'before',v_before,'after',v_after);
end;
$function$;
revoke all on function public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text) from public,anon;
grant execute on function public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text) to authenticated;

create or replace function public.get_lokli_company_admin_promotion_overview()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 select jsonb_build_object(
  'summary',jsonb_build_object(
   'retailer_group_buy_count',(select count(*)::int from public.market_group_buy_campaigns),
   'supplier_group_buy_count',(select count(*)::int from public.supplier_group_buy_campaigns),
   'manufacturer_offer_count',(select count(*)::int from private.manufacturer_offers),
   'store_product_offer_count',(select count(*)::int from public.store_product_offers),
   'active_campaign_count',(select count(*)::int from public.market_group_buy_campaigns where status='active')+(select count(*)::int from public.supplier_group_buy_campaigns where status='active'),
   'retailer_booking_count',(select count(*)::int from public.market_group_buy_bookings),
   'retailer_converted_booking_count',(select count(*)::int from public.market_group_buy_bookings where status in ('converted','completed') or converted_at is not null),
   'supplier_booking_count',(select count(*)::int from public.supplier_group_buy_bookings),
   'pending_approval_count',(select count(*)::int from private.company_admin_promotion_reviews where review_status='pending')
  ),
  'retailer_group_buys',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select c.id,c.title,c.status,c.starts_at,c.ends_at,c.created_at,s.name as store_name,o.name as retailer_name,
    (select count(*)::int from public.market_group_buy_bookings b where b.campaign_id=c.id) as booking_count,
    (select count(*)::int from public.market_group_buy_bookings b where b.campaign_id=c.id and (b.status in ('converted','completed') or b.converted_at is not null)) as converted_count,
    (select count(*)::int from public.market_group_buy_bookings b where b.campaign_id=c.id and b.status='cancelled') as cancelled_count,
    (select count(*)::int from public.market_group_buy_items i where i.campaign_id=c.id) as item_count,
    pc.budget_paise,pc.max_redemptions,pc.max_per_participant,pc.eligibility_mode,pc.allowed_participant_ids,
    coalesce(rv.review_status,'legacy') as review_status,rv.review_reason
   from public.market_group_buy_campaigns c join public.stores s on s.id=c.store_id left join public.organizations o on o.id=s.organization_id
   left join private.company_admin_promotion_controls pc on pc.promotion_type='retailer_group_buy' and pc.promotion_id=c.id
   left join private.company_admin_promotion_reviews rv on rv.promotion_type='retailer_group_buy' and rv.promotion_id=c.id
   order by c.created_at desc limit 100
  ) x),'[]'::jsonb),
  'supplier_group_buys',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select c.id,c.title,c.status,c.starts_at,c.ends_at,c.created_at,c.supplier_name,o.name as supplier_organization_name,
    (select count(*)::int from public.supplier_group_buy_bookings b where b.campaign_id=c.id) as booking_count,
    (select count(*)::int from public.supplier_group_buy_items i where i.campaign_id=c.id) as item_count,
    pc.budget_paise,pc.max_redemptions,pc.max_per_participant,pc.eligibility_mode,pc.allowed_participant_ids,
    coalesce(rv.review_status,'legacy') as review_status,rv.review_reason
   from public.supplier_group_buy_campaigns c left join public.organizations o on o.id=c.supplier_organization_id
   left join private.company_admin_promotion_controls pc on pc.promotion_type='supplier_group_buy' and pc.promotion_id=c.id
   left join private.company_admin_promotion_reviews rv on rv.promotion_type='supplier_group_buy' and rv.promotion_id=c.id
   order by c.created_at desc limit 100
  ) x),'[]'::jsonb),
  'manufacturer_offers',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select m.id,m.title,m.discount_type,m.discount_value,m.minimum_order_value_paise,m.status,m.starts_at,m.ends_at,m.created_at,o.name as manufacturer_name
   from private.manufacturer_offers m join private.manufacturer_profiles p on p.organization_id=m.manufacturer_organization_id join public.organizations o on o.id=p.organization_id order by m.created_at desc limit 100
  ) x),'[]'::jsonb),
  'store_product_offers',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select off.id,off.status,off.available_for_sale,off.selling_price_paise,off.created_at,s.name as store_name,p.title as product_name,ps.sku_code
   from public.store_product_offers off join public.stores s on s.id=off.store_id join public.product_skus ps on ps.id=off.sku_id join public.products p on p.id=ps.product_id order by off.created_at desc limit 100
  ) x),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$function$;
revoke all on function public.get_lokli_company_admin_promotion_overview() from public,anon;
grant execute on function public.get_lokli_company_admin_promotion_overview() to authenticated;
