create or replace function public.get_lokli_company_admin_supplier_audit_history(p_supplier_organization_id uuid,p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.read') then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.organizations o where o.id=p_supplier_organization_id and o.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)) then raise exception 'Supplier organisation not found' using errcode='P0002'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'action',a.action,'reason',a.reason,'before_state',a.before_state,'after_state',a.after_state,'created_at',a.created_at,'actor_name',coalesce(p.full_name,'Lokli Admin')) order by a.created_at desc),'[]'::jsonb)
 into v_result from (select * from private.company_admin_audit_events a where a.action like 'company_admin.supplier.%' and (a.before_state->>'organization_id'=p_supplier_organization_id::text or a.after_state->>'organization_id'=p_supplier_organization_id::text or a.before_state->>'supplier_organization_id'=p_supplier_organization_id::text or a.after_state->>'supplier_organization_id'=p_supplier_organization_id::text or a.before_state->>'id'=p_supplier_organization_id::text or a.after_state->>'id'=p_supplier_organization_id::text) order by a.created_at desc limit greatest(1,least(coalesce(p_limit,50),100))) a left join public.profiles p on p.id=a.actor_user_id;
 return v_result;
end;
$function$;
create or replace function public.get_lokli_company_admin_supplier_relationships(p_supplier_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.read') then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'retailer_organization_id',b.id,'retailer_name',b.name,'relationship_active',r.is_active,'is_preferred',r.is_preferred,'contact_name',r.contact_name,'contact_phone',r.contact_phone,'contact_email',r.contact_email,'supplier_address',r.supplier_address,'payment_terms_days',r.payment_terms_days,'internal_notes',r.internal_notes,'created_at',r.created_at,'updated_at',r.updated_at) order by b.name),'[]'::jsonb)
 into v_result from public.retailer_supplier_relationships r join public.organizations b on b.id=r.buyer_organization_id
 where r.supplier_organization_id=p_supplier_organization_id and exists(select 1 from public.organizations s where s.id=r.supplier_organization_id and s.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id));
 return v_result;
end;
$function$;
create or replace function public.admin_manage_lokli_supplier_relationship(p_relationship_id uuid,p_is_active boolean,p_is_preferred boolean,p_reason text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_before public.retailer_supplier_relationships%rowtype; v_after public.retailer_supplier_relationships%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then raise exception 'Supplier management permission required' using errcode='42501'; end if;
 if p_relationship_id is null or p_is_active is null or p_is_preferred is null or length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>1000 then raise exception 'Relationship, status and a reason of 5 to 1000 characters are required' using errcode='22023'; end if;
 select r.* into v_before from public.retailer_supplier_relationships r join public.organizations s on s.id=r.supplier_organization_id
 where r.id=p_relationship_id and s.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id) for update of r;
 if not found then raise exception 'Supplier-retailer relationship not found' using errcode='P0002'; end if;
 if p_is_preferred and not p_is_active then raise exception 'An inactive relationship cannot be preferred' using errcode='22023'; end if;
 if p_is_preferred then update public.retailer_supplier_relationships set is_preferred=false,updated_by=v_actor,updated_at=now() where buyer_organization_id=v_before.buyer_organization_id and supplier_organization_id=v_before.supplier_organization_id and id<>v_before.id; end if;
 update public.retailer_supplier_relationships set is_active=p_is_active,is_preferred=p_is_preferred,updated_by=v_actor,updated_at=now() where id=p_relationship_id returning * into v_after;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state) values(v_actor,'company_admin.supplier.relationship_changed',btrim(p_reason),jsonb_build_object('relationship_id',v_before.id,'supplier_organization_id',v_before.supplier_organization_id,'buyer_organization_id',v_before.buyer_organization_id,'is_active',v_before.is_active,'is_preferred',v_before.is_preferred),jsonb_build_object('relationship_id',v_after.id,'supplier_organization_id',v_after.supplier_organization_id,'buyer_organization_id',v_after.buyer_organization_id,'is_active',v_after.is_active,'is_preferred',v_after.is_preferred));
 return jsonb_build_object('id',v_after.id,'is_active',v_after.is_active,'is_preferred',v_after.is_preferred);
end;
$function$;