do $migration$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef(
    'private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)'::regprocedure
  ) into v_definition;

  if position('private.has_org_role(p_supplier_organization_id' in lower(v_definition)) = 0 then
    v_updated := replace(
      v_definition,
      'if not private.is_lokli_org_member(p_supplier_organization_id,''supplier'') then raise exception ''Supplier organisation membership required'' using errcode=''42501''; end if;',
      'if not private.is_lokli_org_member(p_supplier_organization_id,''supplier'') then raise exception ''Supplier organisation membership required'' using errcode=''42501''; end if;
 if not private.has_org_role(p_supplier_organization_id,array[''owner'',''admin'']::text[]) then raise exception ''Only supplier owners or admins can manage group-buy campaigns'' using errcode=''42501''; end if;'
    );
    if v_updated = v_definition then
      raise exception 'Supplier campaign creation membership guard not found; refusing unsafe rewrite';
    end if;
    execute v_updated;
  end if;

  select pg_get_functiondef(
    'public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)'::regprocedure
  ) into v_definition;

  if position('private.has_org_role(v_campaign.supplier_organization_id' in lower(v_definition)) = 0 then
    v_updated := replace(
      v_definition,
      'if not private.is_lokli_org_member(v_campaign.supplier_organization_id,''supplier'') then raise exception ''Active supplier organisation membership required'' using errcode=''42501''; end if;',
      'if not private.is_lokli_org_member(v_campaign.supplier_organization_id,''supplier'') then raise exception ''Active supplier organisation membership required'' using errcode=''42501''; end if;
 if not private.has_org_role(v_campaign.supplier_organization_id,array[''owner'',''admin'']::text[]) then raise exception ''Only supplier owners or admins can manage group-buy campaigns'' using errcode=''42501''; end if;'
    );
    if v_updated = v_definition then
      raise exception 'Supplier campaign update membership guard not found; refusing unsafe rewrite';
    end if;
    execute v_updated;
  end if;
end;
$migration$;
