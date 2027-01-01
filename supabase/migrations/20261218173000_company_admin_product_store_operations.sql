-- Company Admin operational controls for shared catalogue products and retailer stores.
create or replace function public.admin_set_lokli_product_status(
  p_product_id uuid,
  p_status text,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor, 'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode = '42501';
  end if;
  if p_product_id is null or p_status not in ('draft','active','archived') then
    raise exception 'Invalid product or catalogue status' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 or char_length(btrim(p_reason)) > 1000 then
    raise exception 'A reason between 5 and 1000 characters is required' using errcode = '22023';
  end if;

  select to_jsonb(p) into v_before from public.products p where p.id=p_product_id for update;
  if v_before is null then raise exception 'Product not found' using errcode = 'P0002'; end if;

  update public.products set status=p_status, updated_at=now()
  where id=p_product_id returning to_jsonb(products) into v_after;

  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.status_changed',btrim(p_reason),v_before,v_after);

  return jsonb_build_object('id',p_product_id,'status',p_status);
end;
$$;

create or replace function public.admin_set_lokli_store_status(
  p_store_id uuid,
  p_status text,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor, 'platform.stores.manage') then
    raise exception 'Company Admin store management permission required' using errcode = '42501';
  end if;
  if p_store_id is null or p_status not in ('draft','active','suspended') then
    raise exception 'Invalid store or operational status' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 or char_length(btrim(p_reason)) > 1000 then
    raise exception 'A reason between 5 and 1000 characters is required' using errcode = '22023';
  end if;

  select to_jsonb(s) into v_before from public.stores s where s.id=p_store_id for update;
  if v_before is null then raise exception 'Store not found' using errcode = 'P0002'; end if;

  update public.stores set status=p_status, updated_at=now()
  where id=p_store_id returning to_jsonb(stores) into v_after;

  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.store.status_changed',btrim(p_reason),v_before,v_after);

  return jsonb_build_object('id',p_store_id,'status',p_status);
end;
$$;

revoke all on function public.admin_set_lokli_product_status(uuid,text,text) from public, anon;
revoke all on function public.admin_set_lokli_store_status(uuid,text,text) from public, anon;
grant execute on function public.admin_set_lokli_product_status(uuid,text,text) to authenticated;
grant execute on function public.admin_set_lokli_store_status(uuid,text,text) to authenticated;
