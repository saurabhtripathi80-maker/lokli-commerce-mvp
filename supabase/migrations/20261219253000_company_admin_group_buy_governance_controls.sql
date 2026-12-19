-- Company Admin governance controls for existing retailer and supplier group-buy campaigns.
create table if not exists private.company_admin_promotion_controls (
  id uuid primary key default gen_random_uuid(),
  promotion_type text not null check (promotion_type in ('retailer_group_buy','supplier_group_buy')),
  promotion_id uuid not null,
  budget_paise bigint check (budget_paise is null or budget_paise >= 0),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  max_per_participant integer check (max_per_participant is null or max_per_participant > 0),
  eligibility_mode text not null default 'all' check (eligibility_mode in ('all','allowlist')),
  allowed_participant_ids uuid[] not null default '{}'::uuid[],
  updated_by uuid not null references auth.users(id),
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (promotion_type,promotion_id),
  check ((eligibility_mode='all' and cardinality(allowed_participant_ids)=0) or (eligibility_mode='allowlist' and cardinality(allowed_participant_ids)>0))
);
revoke all on private.company_admin_promotion_controls from public,anon,authenticated;

create or replace function public.manage_lokli_company_admin_group_buy_controls(
 p_promotion_type text,
 p_promotion_id uuid,
 p_budget_paise bigint,
 p_max_redemptions integer,
 p_max_per_participant integer,
 p_eligibility_mode text,
 p_allowed_participant_ids uuid[],
 p_reason text
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_before jsonb;
 v_after jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then
  raise exception 'Company Admin promotion management permission required' using errcode='42501';
 end if;
 if p_promotion_type not in ('retailer_group_buy','supplier_group_buy') or p_promotion_id is null then
  raise exception 'Unsupported group-buy promotion' using errcode='22023';
 end if;
 if (p_promotion_type='retailer_group_buy' and not exists(select 1 from public.market_group_buy_campaigns where id=p_promotion_id))
 or (p_promotion_type='supplier_group_buy' and not exists(select 1 from public.supplier_group_buy_campaigns where id=p_promotion_id)) then
  raise exception 'Group-buy campaign not found' using errcode='P0002';
 end if;
 if p_budget_paise is not null and p_budget_paise<0 then raise exception 'Budget cannot be negative' using errcode='22023'; end if;
 if p_max_redemptions is not null and p_max_redemptions<1 then raise exception 'Maximum redemptions must be positive' using errcode='22023'; end if;
 if p_max_per_participant is not null and p_max_per_participant<1 then raise exception 'Per-participant limit must be positive' using errcode='22023'; end if;
 if p_eligibility_mode not in ('all','allowlist') or (p_eligibility_mode='allowlist' and coalesce(cardinality(p_allowed_participant_ids),0)=0) or (p_eligibility_mode='all' and coalesce(cardinality(p_allowed_participant_ids),0)>0) then
  raise exception 'Provide an eligible participant allowlist, or select all participants' using errcode='22023';
 end if;
 if p_reason is null or char_length(btrim(p_reason))<5 or char_length(btrim(p_reason))>500 then
  raise exception 'Provide an Admin reason between 5 and 500 characters' using errcode='22023';
 end if;
 select to_jsonb(c) into v_before from private.company_admin_promotion_controls c where c.promotion_type=p_promotion_type and c.promotion_id=p_promotion_id for update;
 insert into private.company_admin_promotion_controls(promotion_type,promotion_id,budget_paise,max_redemptions,max_per_participant,eligibility_mode,allowed_participant_ids,updated_by,reason,updated_at)
 values(p_promotion_type,p_promotion_id,p_budget_paise,p_max_redemptions,p_max_per_participant,p_eligibility_mode,coalesce(p_allowed_participant_ids,'{}'::uuid[]),v_actor,btrim(p_reason),now())
 on conflict(promotion_type,promotion_id) do update set budget_paise=excluded.budget_paise,max_redemptions=excluded.max_redemptions,max_per_participant=excluded.max_per_participant,eligibility_mode=excluded.eligibility_mode,allowed_participant_ids=excluded.allowed_participant_ids,updated_by=excluded.updated_by,reason=excluded.reason,updated_at=now();
 select to_jsonb(c) into v_after from private.company_admin_promotion_controls c where c.promotion_type=p_promotion_type and c.promotion_id=p_promotion_id;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.promotion.group_buy_controls.'||p_promotion_type,btrim(p_reason),v_before,v_after);
 return jsonb_build_object('promotion_type',p_promotion_type,'promotion_id',p_promotion_id,'controls',v_after);
end;
$function$;
revoke all on function public.manage_lokli_company_admin_group_buy_controls(text,uuid,bigint,integer,integer,text,uuid[],text) from public,anon;
grant execute on function public.manage_lokli_company_admin_group_buy_controls(text,uuid,bigint,integer,integer,text,uuid[],text) to authenticated;

create or replace function private.enforce_company_admin_group_buy_controls()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
 v_type text;
 v_campaign uuid;
 v_participant uuid;
 v_booking_status text;
 v_control private.company_admin_promotion_controls%rowtype;
 v_redemptions integer;
 v_participant_redemptions integer;
 v_spend numeric;
 v_line_value numeric;
begin
 if tg_table_name='market_group_buy_booking_items' then
  v_type:='retailer_group_buy';
  select b.campaign_id,b.customer_id,b.status into v_campaign,v_participant,v_booking_status from public.market_group_buy_bookings b where b.id=new.booking_id;
  v_line_value:=new.quantity::numeric*new.deal_price_paise::numeric;
 else
  v_type:='supplier_group_buy';
  select b.campaign_id,b.retailer_organization_id,b.status into v_campaign,v_participant,v_booking_status from public.supplier_group_buy_bookings b where b.id=new.booking_id;
  v_line_value:=new.quantity::numeric*new.unit_price_paise::numeric;
 end if;
 if v_campaign is null or v_participant is null or v_booking_status='cancelled' then return new; end if;
 select * into v_control from private.company_admin_promotion_controls c where c.promotion_type=v_type and c.promotion_id=v_campaign for update;
 if not found then return new; end if;
 if v_control.eligibility_mode='allowlist' and not (v_participant=any(v_control.allowed_participant_ids)) then
  raise exception 'This participant is not eligible for the promotion' using errcode='42501';
 end if;
 if tg_table_name='market_group_buy_booking_items' then
  select count(*)::int into v_redemptions from public.market_group_buy_bookings b where b.campaign_id=v_campaign and b.status<>'cancelled';
  select count(*)::int into v_participant_redemptions from public.market_group_buy_bookings b where b.campaign_id=v_campaign and b.customer_id=v_participant and b.status<>'cancelled';
  select coalesce(sum(i.quantity*i.deal_price_paise),0) into v_spend from public.market_group_buy_booking_items i join public.market_group_buy_bookings b on b.id=i.booking_id where b.campaign_id=v_campaign and b.status<>'cancelled' and (tg_op<>'UPDATE' or i.id<>new.id);
 else
  select count(*)::int into v_redemptions from public.supplier_group_buy_bookings b where b.campaign_id=v_campaign and b.status<>'cancelled';
  select count(*)::int into v_participant_redemptions from public.supplier_group_buy_bookings b where b.campaign_id=v_campaign and b.retailer_organization_id=v_participant and b.status<>'cancelled';
  select coalesce(sum(i.quantity*i.unit_price_paise),0) into v_spend from public.supplier_group_buy_booking_items i join public.supplier_group_buy_bookings b on b.id=i.booking_id where b.campaign_id=v_campaign and b.status<>'cancelled' and (tg_op<>'UPDATE' or i.id<>new.id);
 end if;
 if tg_op='INSERT' and v_control.max_redemptions is not null and v_redemptions>v_control.max_redemptions then
  raise exception 'Promotion redemption limit has been reached' using errcode='22023';
 end if;
 if tg_op='INSERT' and v_control.max_per_participant is not null and v_participant_redemptions>v_control.max_per_participant then
  raise exception 'Participant redemption limit has been reached' using errcode='22023';
 end if;
 if v_control.budget_paise is not null and v_spend+v_line_value>v_control.budget_paise then
  raise exception 'Promotion budget has been exhausted' using errcode='22023';
 end if;
 return new;
end;
$function$;

drop trigger if exists enforce_company_admin_retailer_group_buy_controls on public.market_group_buy_booking_items;
create trigger enforce_company_admin_retailer_group_buy_controls before insert or update on public.market_group_buy_booking_items for each row execute function private.enforce_company_admin_group_buy_controls();
drop trigger if exists enforce_company_admin_supplier_group_buy_controls on public.supplier_group_buy_booking_items;
create trigger enforce_company_admin_supplier_group_buy_controls before insert or update on public.supplier_group_buy_booking_items for each row execute function private.enforce_company_admin_group_buy_controls();
