-- Harden campaign-linked coupon redemption, concurrency and risk visibility.
do $patch$
declare v_definition text; nl text:=chr(10);
begin
 v_definition:=pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure);
 v_definition:=replace(v_definition,
  'select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_coupon_code)) for update;'||nl||
  ' if not found or v_coupon.status<>''active'' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception ''Coupon is not active or has expired''; end if;',
  'select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_coupon_code)) for update;'||nl||
  ' if not found or v_coupon.status<>''active'' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception ''Coupon is not active or has expired''; end if;'||nl||
  ' if v_coupon.campaign_id is not null then'||nl||
  '  if p_campaign_id is distinct from v_coupon.campaign_id then raise exception ''Coupon campaign attribution is invalid''; end if;'||nl||
  '  if not exists(select 1 from private.company_admin_campaign_audience_assignments a where a.campaign_id=v_coupon.campaign_id and a.user_id=v_user and a.audience_group=''exposed'') then raise exception ''Coupon is not available to this customer''; end if;'||nl||
  '  perform 1 from private.company_admin_platform_campaigns c where c.id=v_coupon.campaign_id for update;'||nl||
  ' end if;');
 v_definition:=replace(v_definition,
  'if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)+v_discount>v_coupon.budget_paise then raise exception ''Coupon budget has been exhausted''; end if;',
  'if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)+v_discount>v_coupon.budget_paise then raise exception ''Coupon budget has been exhausted''; end if;'||nl||
  ' if v_coupon.campaign_id is not null and exists(select 1 from private.company_admin_platform_campaigns c where c.id=v_coupon.campaign_id and c.budget_paise is not null and (select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id)+v_discount>c.budget_paise) then raise exception ''Platform campaign subsidy budget has been exhausted''; end if;');
 execute v_definition;
 v_definition:=pg_get_functiondef('public.preview_lokli_platform_coupon(text)'::regprocedure);
 v_definition:=replace(v_definition,
  'if not found or v_coupon.status<>''active'' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception ''Coupon is not active or has expired''; end if;',
  'if not found or v_coupon.status<>''active'' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception ''Coupon is not active or has expired''; end if;'||nl||
  ' if v_coupon.campaign_id is not null and not exists(select 1 from private.company_admin_campaign_audience_assignments a where a.campaign_id=v_coupon.campaign_id and a.user_id=v_user and a.audience_group=''exposed'') then raise exception ''Coupon is not available to this customer''; end if;');
 v_definition:=replace(v_definition,
  'v_discount:=least(v_discount,v_cart_subtotal);',
  'v_discount:=least(v_discount,v_cart_subtotal);'||nl||
  ' if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)+v_discount>v_coupon.budget_paise then raise exception ''Coupon budget has been exhausted''; end if;'||nl||
  ' if v_coupon.campaign_id is not null and exists(select 1 from private.company_admin_platform_campaigns c where c.id=v_coupon.campaign_id and c.budget_paise is not null and (select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id)+v_discount>c.budget_paise) then raise exception ''Platform campaign subsidy budget has been exhausted''; end if;');
 execute v_definition;
 v_definition:=pg_get_functiondef('public.manage_lokli_company_admin_platform_campaign(uuid,text,text,text,text,jsonb,timestamp with time zone,timestamp with time zone,bigint,text)'::regprocedure);
 v_definition:=replace(v_definition,
  'budget_paise=p_budget_paise,status=case when p_starts_at>now() then ''scheduled'' else ''active'' end,updated_by=v_actor',
  'budget_paise=p_budget_paise,status=case when v_status=''paused'' then ''paused'' when p_starts_at>now() then ''scheduled'' else ''active'' end,updated_by=v_actor');
 execute v_definition;
 v_definition:=pg_get_functiondef('public.manage_lokli_platform_coupon(uuid,text,text,text,text,numeric,bigint,bigint,integer,integer,text,jsonb,timestamp with time zone,timestamp with time zone,bigint,text)'::regprocedure);
 v_definition:=replace(v_definition,
  'budget_paise=p_budget_paise,status=case when p_starts_at>now() then ''scheduled'' else ''active'' end,updated_at=now() where id=p_coupon_id',
  'budget_paise=p_budget_paise,status=case when status=''paused'' then ''paused'' when p_starts_at>now() then ''scheduled'' else ''active'' end,updated_at=now() where id=p_coupon_id');
 execute v_definition;
end;
$patch$;
