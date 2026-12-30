-- Include businesses explicitly onboarded as both manufacturer and distributor
-- in Supplier Network Management, without duplicating manufacturer-only records.
do $migration$
declare
  v_definition text;
  v_original_filter text := 'and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)';
  v_replacement_filter text := 'and (not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id) or exists(select 1 from public.supplier_onboarding_details sod where sod.organization_id=o.id and sod.business_type=''manufacturer_distributor''))';
  v_original_select text := 'select o.id,o.name,o.legal_name,o.gstin,o.status,o.created_at,o.updated_at';
  v_replacement_select text := 'select o.id,o.name,o.legal_name,o.gstin,o.status,o.created_at,o.updated_at, coalesce((select sod.business_type from public.supplier_onboarding_details sod where sod.organization_id=o.id),''distributor_supplier'') as business_type, coalesce((select sod.connection_model from public.supplier_onboarding_details sod where sod.organization_id=o.id),''admin_assigned'') as connection_model, coalesce((select sod.dispatch_responsibility from public.supplier_onboarding_details sod where sod.organization_id=o.id),''self_dispatch'') as dispatch_responsibility';
begin
  v_definition := pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure);
  if position(v_original_filter in v_definition)=0 or position(v_original_select in v_definition)=0 then
    raise exception 'Supplier directory definition changed; refusing unsafe automatic replacement';
  end if;
  v_definition := replace(v_definition,v_original_filter,v_replacement_filter);
  v_definition := replace(v_definition,v_original_select,v_replacement_select);
  if position('manufacturer_distributor' in v_definition)=0 or position('connection_model' in v_definition)=0 then
    raise exception 'Combined manufacturer/distributor directory update did not apply';
  end if;
  execute v_definition;
end
$migration$;

comment on function public.get_lokli_company_admin_supplier_directory(text,text,integer,integer) is
  'Company Admin supplier directory includes supplier organisations and manufacturer organisations explicitly onboarded with business_type=manufacturer_distributor; manufacturer-only organisations remain in Manufacturer Management.';
