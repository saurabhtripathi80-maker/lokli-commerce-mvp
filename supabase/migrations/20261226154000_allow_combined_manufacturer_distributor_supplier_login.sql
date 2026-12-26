-- Combined manufacturer + distributor businesses have a Supplier workspace
-- identity as well as a Manufacturer profile. Permit the Supplier login linker
-- only for this explicitly onboarded business type; manufacturer-only remains excluded.
do $migration$
declare
  v_definition text;
  v_old text := $old$and not exists (
      select 1 from private.manufacturer_profiles mp
      where mp.organization_id = o.id
    )$old$;
  v_new text := $new$and (
      not exists (
        select 1 from private.manufacturer_profiles mp
        where mp.organization_id = o.id
      )
      or exists (
        select 1 from public.supplier_onboarding_details sod
        where sod.organization_id = o.id
          and sod.business_type = 'manufacturer_distributor'
      )
    )$new$;
begin
  v_definition := pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure);
  if position(v_old in v_definition)=0 then
    raise exception 'Supplier login linker definition changed; refusing unsafe replacement';
  end if;
  v_definition := replace(v_definition,v_old,v_new);
  if position('manufacturer_distributor' in v_definition)=0 then
    raise exception 'Combined manufacturer/distributor login guard was not added';
  end if;
  execute v_definition;
end
$migration$;
comment on function public.admin_attach_lokli_supplier_login(uuid,uuid,text) is
  'Links Supplier workspace identities to supplier organisations and combined manufacturer-distributors; manufacturer-only organisations use the manufacturer login linker.';
