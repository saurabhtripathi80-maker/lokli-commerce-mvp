create or replace function public.admin_manage_lokli_supplier_relationship(p_relationship_id uuid,p_is_active boolean,p_is_preferred boolean,p_reason text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_before public.retailer_supplier_relationships%rowtype; v_after public.retailer_supplier_relationships%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then raise exception 'Supplier management permission required' using errcode='42501'; end if;
 if p_relationship_id is null or p_is_active is null or p_is_preferred is null or length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>1000 then raise exception 'Relationship, status and a reason of 5 to 1000 characters are required' using errcode='22023'; end if;
 select r.* into v_before from public.retailer_supplier_relationships r join public.organizations s on s.id=r.supplier_organization_id where r.id=p_relationship_id and s.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id) for update of r;
 if not found then raise exception 'Supplier-retailer relationship not found' using errcode='P0002'; end if;
 if p_is_preferred and not p_is_active then raise exception 'An inactive relationship cannot be preferred' using errcode='22023'; end if;
 if p_is_preferred then update public.retailer_supplier_relationships set is_preferred=false,updated_by=v_actor,updated_at=now() where buyer_organization_id=v_before.buyer_organization_id and id<>v_before.id and is_preferred; end if;
 update public.retailer_supplier_relationships set is_active=p_is_active,is_preferred=p_is_preferred,updated_by=v_actor,updated_at=now() where id=p_relationship_id returning * into v_after;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state) values(v_actor,'company_admin.supplier.relationship_changed',btrim(p_reason),jsonb_build_object('relationship_id',v_before.id,'supplier_organization_id',v_before.supplier_organization_id,'buyer_organization_id',v_before.buyer_organization_id,'is_active',v_before.is_active,'is_preferred',v_before.is_preferred),jsonb_build_object('relationship_id',v_after.id,'supplier_organization_id',v_after.supplier_organization_id,'buyer_organization_id',v_after.buyer_organization_id,'is_active',v_after.is_active,'is_preferred',v_after.is_preferred));
 return jsonb_build_object('id',v_after.id,'is_active',v_after.is_active,'is_preferred',v_after.is_preferred);
end;
$function$;