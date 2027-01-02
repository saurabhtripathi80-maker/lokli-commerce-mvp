-- Keep combined manufacturer + distributor organisations fully manageable
-- from Supplier Network after they are intentionally surfaced in that directory.
-- Manufacturer-only organisations remain exclusive to Manufacturer Management.
do $migration$
declare
  v_signature text;
  v_definition text;
  v_old text;
  v_new text;
  v_changed integer;
  v_signatures text[] := array[
    'public.admin_set_lokli_supplier_status(uuid,text,text)',
    'public.get_lokli_company_admin_supplier_operational_detail(uuid)',
    'public.get_lokli_company_admin_supplier_audit_history(uuid,integer)',
    'public.get_lokli_company_admin_supplier_relationships(uuid)'
  ];
begin
  foreach v_signature in array v_signatures loop
    v_definition := pg_get_functiondef(v_signature::regprocedure);
    v_old := 'and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)';
    v_new := 'and (not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id) or exists(select 1 from public.supplier_onboarding_details sod where sod.organization_id=o.id and sod.business_type=''manufacturer_distributor''))';
    if position(v_old in v_definition)>0 then
      v_definition := replace(v_definition,v_old,v_new);
    end if;

    v_old := 'and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id)';
    v_new := 'and (not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id) or exists(select 1 from public.supplier_onboarding_details sod where sod.organization_id=s.id and sod.business_type=''manufacturer_distributor''))';
    if position(v_old in v_definition)>0 then
      v_definition := replace(v_definition,v_old,v_new);
    end if;

    if position('manufacturer_distributor' in v_definition)=0 then
      raise exception 'Combined manufacturer/distributor guard was not added to %',v_signature;
    end if;
    execute v_definition;
  end loop;
end
$migration$;

comment on function public.admin_set_lokli_supplier_status(uuid,text,text) is
  'Company Admin supplier status control includes supplier organisations and combined manufacturer-distributors; manufacturer-only organisations remain in Manufacturer Management.';
comment on function public.get_lokli_company_admin_supplier_operational_detail(uuid) is
  'Supplier operational detail includes supplier organisations and combined manufacturer-distributors; manufacturer-only organisations remain in Manufacturer Management.';
comment on function public.get_lokli_company_admin_supplier_audit_history(uuid,integer) is
  'Supplier audit history includes supplier organisations and combined manufacturer-distributors; manufacturer-only organisations remain in Manufacturer Management.';
comment on function public.get_lokli_company_admin_supplier_relationships(uuid) is
  'Supplier relationships include supplier organisations and combined manufacturer-distributors; manufacturer-only organisations remain in Manufacturer Management.';
