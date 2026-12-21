do $migration$
declare
  v_oid regprocedure;
  v_definition text;
  v_updated text;
  v_targets regprocedure[] := array[
    'public.get_lokli_company_admin_product_catalogue(text,text,text,integer,integer)'::regprocedure,
    'public.get_lokli_company_admin_store_directory(text,text,text,integer,integer)'::regprocedure,
    'public.get_lokli_company_admin_workspace_snapshot()'::regprocedure,
    'public.list_lokli_company_admin_feedback(integer)'::regprocedure,
    'public.list_lokli_company_admin_manufacturers(integer)'::regprocedure
  ];
begin
  foreach v_oid in array v_targets loop
    select pg_get_functiondef(v_oid::oid) into v_definition;
    if position('g.revoked_at is null' in lower(v_definition)) > 0 then
      continue;
    end if;
    v_updated := replace(
      v_definition,
      'g.grant_status = ''active''',
      'g.grant_status = ''active'' and g.revoked_at is null'
    );
    v_updated := replace(
      v_updated,
      'g.grant_status=''active''',
      'g.grant_status=''active'' and g.revoked_at is null'
    );
    if v_updated = v_definition then
      raise exception 'Expected active Company Admin grant predicate missing in %; refusing unsafe rewrite', v_oid;
    end if;
    execute v_updated;
  end loop;
end;
$migration$;
