create or replace function public.admin_update_lokli_supplier_details(
 p_supplier_organization_id uuid,p_name text,p_legal_name text,p_gstin text,
 p_contact_name text,p_contact_email text,p_contact_phone text,p_address text,
 p_area text,p_city text,p_state text,p_postal_code text,
 p_business_type text,p_connection_model text,p_dispatch_responsibility text,p_reason text
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_org_before jsonb;v_details_before jsonb;v_org_after jsonb;v_details_after jsonb;
begin
 if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then
  raise exception 'Supplier management permission required' using errcode='42501';
 end if;
 if p_supplier_organization_id is null or length(btrim(coalesce(p_name,'')))<2 or length(btrim(p_name))>160 then
  raise exception 'Supplier business name must contain 2 to 160 characters' using errcode='22023';
 end if;
 if p_reason is null or length(btrim(p_reason))<5 or length(btrim(p_reason))>1000 then
  raise exception 'A reason between 5 and 1000 characters is required' using errcode='22023';
 end if;
 if nullif(btrim(coalesce(p_gstin,'')),'') is not null and upper(btrim(p_gstin)) !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
  raise exception 'Invalid GSTIN format' using errcode='22023';
 end if;
 if nullif(btrim(coalesce(p_contact_email,'')),'') is not null and btrim(p_contact_email) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
  raise exception 'Invalid contact email' using errcode='22023';
 end if;
 if coalesce(p_business_type,'') not in ('distributor_supplier','manufacturer_distributor')
  or coalesce(p_connection_model,'') not in ('direct_retailers','through_distributors','both','admin_assigned')
  or coalesce(p_dispatch_responsibility,'') not in ('self_dispatch','assigned_distributor') then
  raise exception 'Invalid supplier operating model' using errcode='22023';
 end if;
 select to_jsonb(o) into v_org_before from public.organizations o
 where o.id=p_supplier_organization_id and lower(o.organization_type)='supplier'
 for update;
 if v_org_before is null then raise exception 'Supplier organisation not found' using errcode='P0002'; end if;
 select to_jsonb(d) into v_details_before from public.supplier_onboarding_details d
 where d.organization_id=p_supplier_organization_id;
 update public.organizations o set name=btrim(p_name),legal_name=nullif(btrim(coalesce(p_legal_name,'')),''),gstin=nullif(upper(btrim(coalesce(p_gstin,''))),''),updated_at=now()
 where o.id=p_supplier_organization_id returning to_jsonb(o) into v_org_after;
 insert into public.supplier_onboarding_details(
  organization_id,contact_name,contact_email,contact_phone,address,area,city,state,postal_code,
  business_type,connection_model,dispatch_responsibility,updated_by
 ) values (
  p_supplier_organization_id,nullif(btrim(coalesce(p_contact_name,'')),''),nullif(lower(btrim(coalesce(p_contact_email,''))),''),
  nullif(btrim(coalesce(p_contact_phone,'')),''),nullif(btrim(coalesce(p_address,'')),''),nullif(btrim(coalesce(p_area,'')),''),
  nullif(btrim(coalesce(p_city,'')),''),nullif(btrim(coalesce(p_state,'')),''),nullif(btrim(coalesce(p_postal_code,'')),''),
  p_business_type,p_connection_model,p_dispatch_responsibility,v_actor
 ) on conflict (organization_id) do update set
  contact_name=excluded.contact_name,contact_email=excluded.contact_email,contact_phone=excluded.contact_phone,
  address=excluded.address,area=excluded.area,city=excluded.city,state=excluded.state,postal_code=excluded.postal_code,
  business_type=excluded.business_type,connection_model=excluded.connection_model,
  dispatch_responsibility=excluded.dispatch_responsibility,updated_by=v_actor,updated_at=now()
 returning to_jsonb(supplier_onboarding_details.*) into v_details_after;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
 values(v_actor,'company_admin.supplier.details_updated',btrim(p_reason),
  jsonb_build_object('organization',v_org_before,'onboarding',v_details_before),
  jsonb_build_object('organization',v_org_after,'onboarding',v_details_after));
 return jsonb_build_object('id',p_supplier_organization_id,'updated',true);
end;
$$;
revoke all on function public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text) from public,anon;
grant execute on function public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text) to authenticated;
