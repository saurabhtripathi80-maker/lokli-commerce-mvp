create or replace function public.admin_update_lokli_product_details(
  p_product_id uuid,
  p_title text,
  p_brand_name text,
  p_category_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_before jsonb; v_after jsonb;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_product_id is null or char_length(btrim(coalesce(p_title,''))) < 2 or char_length(btrim(p_title)) > 200 then
    raise exception 'Product title must contain 2 to 200 characters' using errcode='22023';
  end if;
  if char_length(coalesce(p_brand_name,'')) > 160 then
    raise exception 'Brand name must not exceed 160 characters' using errcode='22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 or char_length(btrim(p_reason)) > 1000 then
    raise exception 'A reason between 5 and 1000 characters is required' using errcode='22023';
  end if;
  if p_category_id is not null and not exists(select 1 from public.product_categories c where c.id=p_category_id) then
    raise exception 'Selected product category was not found' using errcode='22023';
  end if;
  select to_jsonb(p) into v_before from public.products p where p.id=p_product_id for update;
  if v_before is null then raise exception 'Product not found' using errcode='P0002'; end if;
  update public.products p
  set title=btrim(p_title),brand_name=nullif(btrim(coalesce(p_brand_name,'')),''),category_id=p_category_id,updated_at=now()
  where p.id=p_product_id returning to_jsonb(p) into v_after;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.details_updated',btrim(p_reason),v_before,v_after);
  return jsonb_build_object('id',p_product_id,'title',p_title,'updated',true);
end;
$$;
revoke all on function public.admin_update_lokli_product_details(uuid,text,text,uuid,text) from public,anon;
grant execute on function public.admin_update_lokli_product_details(uuid,text,text,uuid,text) to authenticated;
