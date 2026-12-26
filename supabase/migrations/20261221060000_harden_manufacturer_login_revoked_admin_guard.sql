do $migration$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef(
    'public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure
  ) into v_definition;

  v_updated := replace(
    v_definition,
    'g.grant_status=''active'' and g.revoked_at is null and g.staff_role=''super_admin''',
    'g.grant_status=''active'' and g.revoked_at is null and g.staff_role=''super_admin'''
  );

  if position('g.revoked_at is null' in lower(v_definition)) > 0 then
    raise notice 'Manufacturer login revocation guard already present; no change required.';
    return;
  end if;

  v_updated := replace(
    v_definition,
    'g.grant_status=''active'' and g.staff_role=''super_admin''',
    'g.grant_status=''active'' and g.revoked_at is null and g.staff_role=''super_admin'''
  );

  if v_updated = v_definition then
    raise exception 'Expected manufacturer login Admin grant guard was not found; refusing an unsafe function rewrite.';
  end if;

  execute v_updated;
end;
$migration$;
