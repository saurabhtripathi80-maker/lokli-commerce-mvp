do $migration$
declare
  v_oid regprocedure;
  v_definition text;
  v_updated text;
  v_targets regprocedure[] := array[
    'public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text)'::regprocedure,
    'public.admin_create_lokli_manufacturer_offer(uuid,text,text,text,numeric,bigint,timestamptz,timestamptz,boolean)'::regprocedure,
    'public.admin_create_lokli_manufacturer_product(uuid,text,text,uuid,text,text,text,text,text,numeric,bigint,bigint,numeric,text,numeric)'::regprocedure,
    'public.admin_update_lokli_company_admin_feedback(uuid,text,text)'::regprocedure,
    'public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb)'::regprocedure,
    'public.create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamptz,timestamptz,uuid,uuid,numeric,bigint,numeric)'::regprocedure,
    'public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb)'::regprocedure
  ];
begin
  foreach v_oid in array v_targets loop
    select pg_get_functiondef(v_oid::oid) into v_definition;
    if position('g.revoked_at is null' in lower(v_definition)) > 0 then
      continue;
    end if;
    v_updated := regexp_replace(
      v_definition,
      'g[.]grant_status[[:space:]]*=[[:space:]]*''active''',
      'g.grant_status=''active'' and g.revoked_at is null',
      'gi'
    );
    if v_updated = v_definition then
      raise exception 'Expected active Company Admin grant predicate missing in %; refusing unsafe rewrite', v_oid;
    end if;
    execute v_updated;
  end loop;
end;
$migration$;
