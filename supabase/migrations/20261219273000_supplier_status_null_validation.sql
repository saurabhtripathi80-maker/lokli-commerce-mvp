create or replace function public.admin_set_lokli_supplier_status(
  p_supplier_organization_id uuid,
  p_status text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before public.organizations%rowtype;
  v_after public.organizations%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then
    raise exception 'Supplier management permission required' using errcode='42501';
  end if;
  if p_supplier_organization_id is null or p_status is null or p_status not in ('pending','active','suspended')
     or length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>1000 then
    raise exception 'Supplier, valid status and a reason of 5 to 1000 characters are required' using errcode='22023';
  end if;
  select * into v_before from public.organizations o
  where o.id=p_supplier_organization_id and lower(o.organization_type)='supplier'
    and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
  for update;
  if not found then raise exception 'Supplier organisation not found' using errcode='P0002'; end if;
  update public.organizations set status=p_status,updated_at=now()
  where id=p_supplier_organization_id returning * into v_after;
  update public.supplier_login_accounts
  set status=case when p_status='active' then 'active' else 'suspended' end
  where organization_id=p_supplier_organization_id;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.supplier.status_changed',btrim(p_reason),
    jsonb_build_object('organization_id',v_before.id,'name',v_before.name,'status',v_before.status),
    jsonb_build_object('organization_id',v_after.id,'name',v_after.name,'status',v_after.status));
  return jsonb_build_object('id',v_after.id,'status',v_after.status);
end;
$function$;
revoke all on function public.admin_set_lokli_supplier_status(uuid,text,text) from public,anon;
grant execute on function public.admin_set_lokli_supplier_status(uuid,text,text) to authenticated;