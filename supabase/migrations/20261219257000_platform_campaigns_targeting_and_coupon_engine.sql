-- Lokli platform campaigns, audience targeting and coupon foundation.
create table if not exists private.company_admin_platform_campaigns (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(btrim(name)) between 3 and 160),
 description text,
 campaign_type text not null check(campaign_type in ('discount','coupon','awareness','seasonal','supplier_push','manufacturer_push')),
 status text not null default 'draft' check(status in ('draft','scheduled','active','paused','completed','cancelled')),
 audience_level text not null check(audience_level in ('all_customers','new_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers','time_session')),
 targeting jsonb not null default '{}'::jsonb,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 budget_paise bigint check(budget_paise is null or budget_paise>=0),
 created_by uuid not null references auth.users(id),
 updated_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(ends_at>starts_at),
 check(jsonb_typeof(targeting)='object')
);
create index if not exists company_admin_platform_campaigns_status_dates_idx on private.company_admin_platform_campaigns(status,starts_at,ends_at);
create table if not exists private.company_admin_campaign_events (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references private.company_admin_platform_campaigns(id) on delete cascade,
 user_id uuid references auth.users(id),
 event_type text not null check(event_type in ('impression','click','conversion','dismiss')),
 checkout_group_id uuid references public.checkout_groups(id),
 attributed_revenue_paise bigint not null default 0 check(attributed_revenue_paise>=0),
 created_at timestamptz not null default now(),
 unique(campaign_id,user_id,event_type,checkout_group_id)
);
create index if not exists company_admin_campaign_events_campaign_idx on private.company_admin_campaign_events(campaign_id,event_type,created_at);
create table if not exists private.lokli_platform_coupons (
 id uuid primary key default gen_random_uuid(),
 code text not null unique,
 title text not null,
 description text,
 discount_type text not null check(discount_type in ('percentage','fixed')),
 discount_value numeric(12,2) not null check(discount_value>0),
 max_discount_paise bigint check(max_discount_paise is null or max_discount_paise>=0),
 minimum_order_paise bigint not null default 0 check(minimum_order_paise>=0),
 max_redemptions integer check(max_redemptions is null or max_redemptions>0),
 max_per_customer integer not null default 1 check(max_per_customer>0),
 audience_level text not null default 'all_customers' check(audience_level in ('all_customers','new_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers')),
 targeting jsonb not null default '{}'::jsonb,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 status text not null default 'draft' check(status in ('draft','scheduled','active','paused','expired','cancelled')),
 budget_paise bigint check(budget_paise is null or budget_paise>=0),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(ends_at>starts_at),
 check(jsonb_typeof(targeting)='object'),
 check(discount_type<>'percentage' or discount_value<=100)
);
create index if not exists lokli_platform_coupons_code_status_idx on private.lokli_platform_coupons(lower(code),status,starts_at,ends_at);
create table if not exists private.lokli_coupon_redemptions (
 id uuid primary key default gen_random_uuid(),
 coupon_id uuid not null references private.lokli_platform_coupons(id),
 customer_id uuid not null references auth.users(id),
 checkout_group_id uuid not null unique references public.checkout_groups(id),
 order_subtotal_paise bigint not null,
 discount_paise bigint not null check(discount_paise>0),
 created_at timestamptz not null default now(),
 unique(coupon_id,customer_id,checkout_group_id)
);
create index if not exists lokli_coupon_redemptions_customer_idx on private.lokli_coupon_redemptions(coupon_id,customer_id);
alter table public.checkout_groups add column if not exists coupon_id uuid references private.lokli_platform_coupons(id);
alter table public.checkout_groups add column if not exists coupon_code text;
revoke all on private.company_admin_platform_campaigns,private.company_admin_campaign_events,private.lokli_platform_coupons,private.lokli_coupon_redemptions from public,anon,authenticated;

create or replace function private.company_admin_campaign_audience_count(p_level text,p_targeting jsonb)
returns bigint language plpgsql stable security definer set search_path=''
as $function$
declare v_count bigint; v_city text:=nullif(btrim(p_targeting->>'city'),''); v_state text:=nullif(btrim(p_targeting->>'state'),''); v_area text:=nullif(btrim(p_targeting->>'area'),'');
begin
 if p_level in ('all_customers','new_customers','area','state') then
  select count(distinct p.id) into v_count from public.profiles p
  where p.role::text='customer' and p.account_status::text='active'
  and (p_level<>'new_customers' or p.created_at>=coalesce(nullif(p_targeting->>'new_customer_days','')::int,30)*interval '1 day' * -1 + now())
  and (p_level<>'area' or exists(select 1 from public.customer_addresses a where a.user_id=p.id and (v_area is null or lower(a.locality)=lower(v_area)) and (v_city is null or lower(a.city)=lower(v_city))))
  and (p_level<>'state' or exists(select 1 from public.customer_addresses a where a.user_id=p.id and v_state is not null and lower(a.state)=lower(v_state)));
 elsif p_level in ('all_retailers','new_retailers','retailers','suppliers','manufacturers') then
  select count(distinct o.id) into v_count from public.organizations o
  where o.status='active'
  and o.organization_type=case when p_level in ('all_retailers','new_retailers','retailers') then 'retailer' else case when p_level='suppliers' then 'supplier' else 'manufacturer' end end
  and (p_level<>'new_retailers' or o.created_at>=now()-coalesce(nullif(p_targeting->>'new_retailer_days','')::int,30)*interval '1 day')
  and (v_state is null or exists(select 1 from public.stores s where s.organization_id=o.id and lower(s.state)=lower(v_state)))
  and (v_area is null or exists(select 1 from public.stores s where s.organization_id=o.id and lower(s.locality)=lower(v_area)));
 else
  select count(distinct p.id) into v_count from public.profiles p where p.role::text='customer' and p.account_status::text='active';
 end if;
 return coalesce(v_count,0);
end;
$function$;

create or replace function public.manage_lokli_company_admin_platform_campaign(
 p_campaign_id uuid,p_name text,p_description text,p_campaign_type text,p_audience_level text,p_targeting jsonb,
 p_starts_at timestamptz,p_ends_at timestamptz,p_budget_paise bigint,p_action text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_id uuid; v_status text; v_count bigint; v_before jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin platform.manage permission required' using errcode='42501'; end if;
 if p_action not in ('create','update','schedule','pause','resume','cancel') then raise exception 'Unsupported platform campaign action' using errcode='22023'; end if;
 if p_action in ('create','update','schedule') then
  if p_name is null or char_length(btrim(p_name)) not between 3 and 160 or p_campaign_type not in ('discount','coupon','awareness','seasonal','supplier_push','manufacturer_push') or p_audience_level not in ('all_customers','new_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers','time_session') or p_targeting is null or jsonb_typeof(p_targeting)<>'object' or p_starts_at is null or p_ends_at<=p_starts_at or (p_budget_paise is not null and p_budget_paise<0) then raise exception 'Campaign details, valid audience, schedule and budget are required' using errcode='22023'; end if;
  if p_audience_level='area' and nullif(btrim(p_targeting->>'city'),'') is null then raise exception 'Area campaigns require a city and optionally an area'; end if;
  if p_audience_level='state' and nullif(btrim(p_targeting->>'state'),'') is null then raise exception 'State campaigns require a state'; end if;
  if p_audience_level='time_session' and (nullif(p_targeting->>'session_start','') is null or nullif(p_targeting->>'session_end','') is null) then raise exception 'Time-session campaigns require session_start and session_end'; end if;
  if p_action='create' then
   insert into private.company_admin_platform_campaigns(name,description,campaign_type,audience_level,targeting,starts_at,ends_at,budget_paise,status,created_by,updated_by)
   values(btrim(p_name),nullif(btrim(p_description),''),p_campaign_type,p_audience_level,p_targeting,p_starts_at,p_ends_at,p_budget_paise,case when p_starts_at>now() then 'scheduled' else 'active' end,v_actor,v_actor) returning id,status into v_id,v_status;
  else
   select to_jsonb(c),c.status into v_before,v_status from private.company_admin_platform_campaigns c where c.id=p_campaign_id for update;
   if v_status is null then raise exception 'Platform campaign not found'; end if;
   if v_status in ('completed','cancelled') then raise exception 'Completed or cancelled campaigns cannot be edited'; end if;
   update private.company_admin_platform_campaigns set name=btrim(p_name),description=nullif(btrim(p_description),''),campaign_type=p_campaign_type,audience_level=p_audience_level,targeting=p_targeting,starts_at=p_starts_at,ends_at=p_ends_at,budget_paise=p_budget_paise,status=case when p_starts_at>now() then 'scheduled' else 'active' end,updated_by=v_actor,updated_at=now() where id=p_campaign_id returning id,status into v_id,v_status;
  end if;
 else
  select to_jsonb(c),c.status into v_before,v_status from private.company_admin_platform_campaigns c where c.id=p_campaign_id for update;
  if v_status is null then raise exception 'Platform campaign not found'; end if;
  if p_action='pause' then if v_status not in ('active','scheduled') then raise exception 'Only active or scheduled campaigns can be paused'; end if; v_status:='paused';
  elsif p_action='resume' then if v_status<>'paused' then raise exception 'Only paused campaigns can resume'; end if; v_status:=case when (v_before->>'starts_at')::timestamptz>now() then 'scheduled' else 'active' end;
  else if v_status in ('completed','cancelled') then raise exception 'Campaign already closed'; end if; v_status:='cancelled'; end if;
  update private.company_admin_platform_campaigns set status=v_status,updated_by=v_actor,updated_at=now() where id=p_campaign_id returning id into v_id;
 end if;
 select private.company_admin_campaign_audience_count(c.audience_level,c.targeting) into v_count from private.company_admin_platform_campaigns c where c.id=v_id;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 select v_actor,null,'company_admin.platform_campaign.'||p_action,'Lokli platform campaign management',v_before,to_jsonb(c) from private.company_admin_platform_campaigns c where c.id=v_id;
 return (select to_jsonb(c)||jsonb_build_object('audience_count',v_count) from private.company_admin_platform_campaigns c where c.id=v_id);
end;
$function$;
revoke all on function public.manage_lokli_company_admin_platform_campaign(uuid,text,text,text,text,jsonb,timestamptz,timestamptz,bigint,text) from public,anon;
grant execute on function public.manage_lokli_company_admin_platform_campaign(uuid,text,text,text,text,jsonb,timestamptz,timestamptz,bigint,text) to authenticated;

create or replace function public.get_lokli_company_admin_platform_campaigns()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform.read permission required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object(
  'audience_count',private.company_admin_campaign_audience_count(c.audience_level,c.targeting),
  'impressions',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='impression'),
  'clicks',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='click'),
  'conversions',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion'),
  'attributed_revenue_paise',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion')
 ) order by c.created_at desc) from private.company_admin_platform_campaigns c),'[]'::jsonb);
end;
$function$;
revoke all on function public.get_lokli_company_admin_platform_campaigns() from public,anon;
grant execute on function public.get_lokli_company_admin_platform_campaigns() to authenticated;

create or replace function public.manage_lokli_platform_coupon(
 p_coupon_id uuid,p_code text,p_title text,p_description text,p_discount_type text,p_discount_value numeric,
 p_max_discount_paise bigint,p_minimum_order_paise bigint,p_max_redemptions integer,p_max_per_customer integer,
 p_audience_level text,p_targeting jsonb,p_starts_at timestamptz,p_ends_at timestamptz,p_budget_paise bigint,p_action text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_id uuid; v_before jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin platform.manage permission required' using errcode='42501'; end if;
 if p_action not in ('create','update','activate','pause','cancel') then raise exception 'Unsupported coupon action' using errcode='22023'; end if;
 if p_action in ('create','update') then
  if p_code is null or p_code !~ '^[A-Za-z0-9_-]{3,32}$' or p_title is null or char_length(btrim(p_title)) not between 3 and 120 or p_discount_type not in ('percentage','fixed') or p_discount_value<=0 or (p_discount_type='percentage' and p_discount_value>100) or p_minimum_order_paise<0 or p_max_per_customer<1 or p_starts_at is null or p_ends_at<=p_starts_at or p_audience_level not in ('all_customers','new_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers') then raise exception 'Coupon fields are invalid'; end if;
  if p_action='create' then
   insert into private.lokli_platform_coupons(code,title,description,discount_type,discount_value,max_discount_paise,minimum_order_paise,max_redemptions,max_per_customer,audience_level,targeting,starts_at,ends_at,budget_paise,status,created_by)
   values(upper(btrim(p_code)),btrim(p_title),nullif(btrim(p_description),''),p_discount_type,p_discount_value,p_max_discount_paise,p_minimum_order_paise,p_max_redemptions,p_max_per_customer,p_audience_level,coalesce(p_targeting,'{}'),p_starts_at,p_ends_at,p_budget_paise,case when p_starts_at>now() then 'scheduled' else 'active' end,v_actor) returning id into v_id;
  else
   select to_jsonb(c) into v_before from private.lokli_platform_coupons c where c.id=p_coupon_id for update;
   if v_before is null then raise exception 'Coupon not found'; end if;
   update private.lokli_platform_coupons set code=upper(btrim(p_code)),title=btrim(p_title),description=nullif(btrim(p_description),''),discount_type=p_discount_type,discount_value=p_discount_value,max_discount_paise=p_max_discount_paise,minimum_order_paise=p_minimum_order_paise,max_redemptions=p_max_redemptions,max_per_customer=p_max_per_customer,audience_level=p_audience_level,targeting=coalesce(p_targeting,'{}'),starts_at=p_starts_at,ends_at=p_ends_at,budget_paise=p_budget_paise,status=case when p_starts_at>now() then 'scheduled' else 'active' end,updated_at=now() where id=p_coupon_id returning id into v_id;
  end if;
 else
  select to_jsonb(c) into v_before from private.lokli_platform_coupons c where c.id=p_coupon_id for update;
  if v_before is null then raise exception 'Coupon not found'; end if;
  update private.lokli_platform_coupons set status=case when p_action='activate' then case when starts_at>now() then 'scheduled' else 'active' end when p_action='pause' then 'paused' else 'cancelled' end,updated_at=now() where id=p_coupon_id returning id into v_id;
 end if;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 select v_actor,null,'company_admin.coupon.'||p_action,'Lokli platform coupon management',v_before,to_jsonb(c) from private.lokli_platform_coupons c where c.id=v_id;
 return (select to_jsonb(c) from private.lokli_platform_coupons c where c.id=v_id);
end;
$function$;
revoke all on function public.manage_lokli_platform_coupon(uuid,text,text,text,text,numeric,bigint,bigint,integer,integer,text,jsonb,timestamptz,timestamptz,bigint,text) from public,anon;
grant execute on function public.manage_lokli_platform_coupon(uuid,text,text,text,text,numeric,bigint,bigint,integer,integer,text,jsonb,timestamptz,timestamptz,bigint,text) to authenticated;

create or replace function public.preview_lokli_platform_coupon(p_code text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_coupon private.lokli_platform_coupons%rowtype; v_cart_subtotal bigint; v_count bigint; v_discount bigint; v_address public.customer_addresses%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select coalesce(sum(round(o.selling_price_paise*ci.quantity)::bigint),0) into v_cart_subtotal
 from public.carts c join public.cart_items ci on ci.cart_id=c.id join public.store_product_offers o on o.id=ci.offer_id
 where c.customer_id=v_user and c.status='active';
 if p_code is null or btrim(p_code)='' then raise exception 'Enter a coupon code'; end if;
 select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_code)) for share;
 if not found or v_coupon.status<>'active' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception 'Coupon is not active or has expired'; end if;
 if v_cart_subtotal<v_coupon.minimum_order_paise then raise exception 'Minimum order value for this coupon is not met'; end if;
 select count(*) into v_count from private.lokli_coupon_redemptions where coupon_id=v_coupon.id and customer_id=v_user;
 if v_count>=v_coupon.max_per_customer then raise exception 'You have reached this coupon redemption limit'; end if;
 if v_coupon.max_redemptions is not null and (select count(*) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)>=v_coupon.max_redemptions then raise exception 'Coupon redemption limit has been reached'; end if;
 if v_coupon.audience_level='new_customers' and exists(select 1 from public.checkout_groups where customer_id=v_user and status='placed') then raise exception 'This coupon is for new customers'; end if;
 if v_coupon.audience_level='area' or v_coupon.audience_level='state' then
  select * into v_address from public.customer_addresses where user_id=v_user order by is_default desc,created_at desc limit 1;
  if v_coupon.audience_level='area' and lower(coalesce(v_address.locality,''))<>lower(coalesce(v_coupon.targeting->>'area','')) then raise exception 'Coupon is not available in your area'; end if;
  if v_coupon.audience_level='state' and lower(coalesce(v_address.state,''))<>lower(coalesce(v_coupon.targeting->>'state','')) then raise exception 'Coupon is not available in your state'; end if;
 end if;
 v_discount:=case when v_coupon.discount_type='percentage' then round(v_cart_subtotal*v_coupon.discount_value/100)::bigint else round(v_coupon.discount_value*100)::bigint end;
 if v_coupon.max_discount_paise is not null then v_discount:=least(v_discount,v_coupon.max_discount_paise); end if;
 v_discount:=least(v_discount,v_cart_subtotal);
 return jsonb_build_object('coupon_id',v_coupon.id,'code',v_coupon.code,'title',v_coupon.title,'subtotal_paise',v_cart_subtotal,'discount_paise',v_discount,'payable_paise',v_cart_subtotal-v_discount);
end;
$function$;
revoke all on function public.preview_lokli_platform_coupon(text) from public,anon;
grant execute on function public.preview_lokli_platform_coupon(text) to authenticated;
