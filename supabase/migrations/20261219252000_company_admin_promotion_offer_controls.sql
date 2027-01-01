create or replace function public.manage_lokli_company_admin_promotion_offer(
 p_promotion_type text,
 p_promotion_id uuid,
 p_action text,
 p_reason text
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_before jsonb;
 v_after jsonb;
 v_owner uuid;
 v_status text;
 v_title text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then
  raise exception 'Company Admin promotion management permission required' using errcode='42501';
 end if;
 if p_promotion_id is null or p_promotion_type not in ('manufacturer_offer','store_product_offer') or p_action not in ('pause','activate','publish') then
  raise exception 'Unsupported promotion type or action' using errcode='22023';
 end if;
 if p_reason is null or char_length(btrim(p_reason))<5 or char_length(btrim(p_reason))>500 then
  raise exception 'Provide a reason between 5 and 500 characters' using errcode='22023';
 end if;
 if p_promotion_type='manufacturer_offer' then
  if p_action not in ('pause','activate') then raise exception 'Manufacturer offers support pause or activate'; end if;
  select jsonb_build_object('id',id,'status',status,'starts_at',starts_at,'ends_at',ends_at,'title',title),
   manufacturer_organization_id,status,title
  into v_before,v_owner,v_status,v_title
  from private.manufacturer_offers where id=p_promotion_id for update;
  if not found then raise exception 'Manufacturer offer not found' using errcode='P0002'; end if;
  if p_action='activate' then
   if (v_before->>'ends_at')::timestamptz<=now() then raise exception 'Expired manufacturer offers cannot be activated'; end if;
   update private.manufacturer_offers set status='active',updated_at=now() where id=p_promotion_id;
  else
   if v_status='expired' then raise exception 'Expired manufacturer offers cannot be paused'; end if;
   update private.manufacturer_offers set status='paused',updated_at=now() where id=p_promotion_id;
  end if;
  select jsonb_build_object('id',id,'status',status,'starts_at',starts_at,'ends_at',ends_at,'title',title)
   into v_after from private.manufacturer_offers where id=p_promotion_id;
 else
  if p_action not in ('pause','publish') then raise exception 'Store product offers support pause or publish'; end if;
  select jsonb_build_object('id',o.id,'status',o.status,'available_for_sale',o.available_for_sale,'selling_price_paise',o.selling_price_paise),
   s.organization_id,o.status,ps.sku_code
  into v_before,v_owner,v_status,v_title
  from public.store_product_offers o
  join public.stores s on s.id=o.store_id
  join public.product_skus ps on ps.id=o.sku_id
  where o.id=p_promotion_id for update of o;
  if not found then raise exception 'Store product offer not found' using errcode='P0002'; end if;
  if p_action='publish' then
   if not exists(select 1 from public.store_product_offers o join public.stores s on s.id=o.store_id join public.product_skus ps on ps.id=o.sku_id where o.id=p_promotion_id and s.status='active' and ps.status='active') then
    raise exception 'Only offers for active stores and active SKUs can be published';
   end if;
   update public.store_product_offers set status='published',updated_at=now() where id=p_promotion_id;
  else
   update public.store_product_offers set status='paused',updated_at=now() where id=p_promotion_id;
  end if;
  select jsonb_build_object('id',id,'status',status,'available_for_sale',available_for_sale,'selling_price_paise',selling_price_paise)
   into v_after from public.store_product_offers where id=p_promotion_id;
 end if;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.promotion.'||p_promotion_type||'.'||p_action,btrim(p_reason),v_before,v_after);
 return jsonb_build_object('promotion_type',p_promotion_type,'promotion_id',p_promotion_id,'action',p_action,'before',v_before,'after',v_after);
end;
$function$;
revoke all on function public.manage_lokli_company_admin_promotion_offer(text,uuid,text,text) from public,anon;
grant execute on function public.manage_lokli_company_admin_promotion_offer(text,uuid,text,text) to authenticated;
