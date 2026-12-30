create or replace function public.get_lokli_company_admin_supplier_audit_history(p_supplier_organization_id uuid,p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.read') then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.organizations o where o.id=p_supplier_organization_id and o.organization_type='supplier') then raise exception 'Supplier organisation not found' using errcode='P0002'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'action',a.action,'reason',a.reason,'before_state',a.before_state,'after_state',a.after_state,'created_at',a.created_at,'actor_name',coalesce(p.full_name,'Lokli Admin')) order by a.created_at desc),'[]'::jsonb)
 into v_result
 from (select * from private.company_admin_audit_events a where
  (a.action like 'company_admin.supplier.%' and (a.before_state->>'organization_id'=p_supplier_organization_id::text or a.after_state->>'organization_id'=p_supplier_organization_id::text or a.before_state->>'supplier_organization_id'=p_supplier_organization_id::text or a.after_state->>'supplier_organization_id'=p_supplier_organization_id::text or a.before_state->>'id'=p_supplier_organization_id::text or a.after_state->>'id'=p_supplier_organization_id::text))
  order by a.created_at desc limit greatest(1,least(coalesce(p_limit,50),100))) a
 left join public.profiles p on p.id=a.actor_user_id;
 return v_result;
end;
$function$;
revoke all on function public.get_lokli_company_admin_supplier_audit_history(uuid,integer) from public,anon;
grant execute on function public.get_lokli_company_admin_supplier_audit_history(uuid,integer) to authenticated;