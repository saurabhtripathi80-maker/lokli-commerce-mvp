-- Harden Admin product governance against invalid category trees and false identity links.
-- Supplier mapping update/status support already exists in the guarded RPC and is surfaced in the UI.

create or replace function public.admin_save_product_category(
  p_id uuid, p_name text, p_parent_id uuid, p_is_active boolean
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_row public.product_categories%rowtype; v_slug text;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Category name must be between 1 and 100 characters' using errcode='22023';
  end if;
  if p_parent_id is not null then
    if p_id=p_parent_id then
      raise exception 'A category cannot be its own parent' using errcode='22023';
    end if;
    if not exists(select 1 from public.product_categories where id=p_parent_id and is_active=true) then
      raise exception 'Parent category must exist and be active' using errcode='22023';
    end if;
    if p_id is not null and exists (
      with recursive descendants(id) as (
        select id from public.product_categories where parent_id=p_id
        union
        select c.id from public.product_categories c join descendants d on c.parent_id=d.id
      )
      select 1 from descendants where id=p_parent_id
    ) then
      raise exception 'A category cannot be moved below one of its own descendants' using errcode='22023';
    end if;
  end if;
  if exists(select 1 from public.product_categories c where lower(btrim(c.name))=lower(btrim(p_name))
      and c.parent_id is not distinct from p_parent_id and c.id is distinct from p_id) then
    raise exception 'A category with this name already exists under the selected parent' using errcode='23505';
  end if;
  v_slug:=trim(both '-' from regexp_replace(lower(btrim(p_name)),'[^a-z0-9]+','-','g'));
  if v_slug='' then v_slug:='category-'||substr(gen_random_uuid()::text,1,8); end if;
  if exists(select 1 from public.product_categories c where c.slug=v_slug and c.id is distinct from p_id) then
    v_slug:=v_slug||'-'||substr(gen_random_uuid()::text,1,8);
  end if;
  if p_id is null then
    insert into public.product_categories(name,slug,parent_id,is_active)
    values(btrim(p_name),v_slug,p_parent_id,coalesce(p_is_active,true)) returning * into v_row;
  else
    update public.product_categories set name=btrim(p_name),slug=v_slug,parent_id=p_parent_id,
      is_active=coalesce(p_is_active,true),updated_at=now()
      where id=p_id returning * into v_row;
    if not found then raise exception 'Category not found' using errcode='P0002'; end if;
  end if;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.category_saved','Category created or updated',
    null,jsonb_build_object('id',v_row.id,'name',v_row.name,'slug',v_row.slug,'parent_id',v_row.parent_id,'is_active',v_row.is_active));
  return jsonb_build_object('id',v_row.id,'name',v_row.name,'slug',v_row.slug,'parent_id',v_row.parent_id,'is_active',v_row.is_active);
end;
$function$;

create or replace function public.admin_confirm_product_identity_match(
  p_canonical_product_id uuid,p_matched_product_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_id uuid;
  v_canonical public.products%rowtype;
  v_matched public.products%rowtype;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_canonical_product_id is null or p_matched_product_id is null or p_canonical_product_id=p_matched_product_id
    or p_reason is null or char_length(btrim(p_reason))<5 then
    raise exception 'Choose two different products and provide a reason of at least 5 characters' using errcode='22023';
  end if;
  select * into v_canonical from public.products where id=p_canonical_product_id;
  if not found then raise exception 'Canonical product not found' using errcode='P0002'; end if;
  select * into v_matched from public.products where id=p_matched_product_id;
  if not found then raise exception 'Matched product not found' using errcode='P0002'; end if;
  if lower(regexp_replace(btrim(v_canonical.title),'[[:space:]]+',' ','g'))
       <> lower(regexp_replace(btrim(v_matched.title),'[[:space:]]+',' ','g'))
     or lower(regexp_replace(btrim(coalesce(v_canonical.brand_name,'')),'[[:space:]]+',' ','g'))
       <> lower(regexp_replace(btrim(coalesce(v_matched.brand_name,'')),'[[:space:]]+',' ','g')) then
    raise exception 'Only products with the same normalized product name and brand can be matched' using errcode='22023';
  end if;
  if exists(select 1 from private.product_catalogue_identity_matches
    where canonical_product_id=p_matched_product_id and matched_product_id=p_canonical_product_id) then
    raise exception 'This product pair is already recorded in the opposite direction' using errcode='23505';
  end if;
  insert into private.product_catalogue_identity_matches(canonical_product_id,matched_product_id,reason,created_by)
  values(p_canonical_product_id,p_matched_product_id,btrim(p_reason),v_actor)
  on conflict(canonical_product_id,matched_product_id) do update
    set status='confirmed',reason=excluded.reason,created_by=excluded.created_by,created_at=now()
  returning id into v_id;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.identity_match_confirmed',btrim(p_reason),null,
    jsonb_build_object('match_id',v_id,'canonical_product_id',p_canonical_product_id,'matched_product_id',p_matched_product_id));
  return jsonb_build_object('id',v_id,'status','confirmed');
end;
$function$;

revoke all on function public.admin_save_product_category(uuid,text,uuid,boolean) from public,anon;
revoke all on function public.admin_confirm_product_identity_match(uuid,uuid,text) from public,anon;
grant execute on function public.admin_save_product_category(uuid,text,uuid,boolean) to authenticated;
grant execute on function public.admin_confirm_product_identity_match(uuid,uuid,text) to authenticated;
