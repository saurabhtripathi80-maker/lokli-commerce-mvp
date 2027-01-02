-- Restore the Khata permission check in the direct POS sale RPC.
-- Some environments had this guard overwritten by a later function replacement.
do $migration$
declare
  v_definition text;
  v_updated text;
  v_signature regprocedure := 'public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure;
begin
  v_definition := pg_catalog.pg_get_functiondef(v_signature);

  if position('khata.manage' in v_definition) > 0
     and position('Khata permission required to create a credit bill' in v_definition) > 0 then
    return;
  end if;

  if position($anchor$  if v_credit_amount > 0 then
    insert into public.khata_accounts$anchor$ in v_definition) = 0 then
    raise exception 'POS credit insertion point did not match; refusing to replace the function';
  end if;

  v_updated := pg_catalog.replace(
    v_definition,
    $anchor$  if v_credit_amount > 0 then
    insert into public.khata_accounts$anchor$,
    $replacement$  if v_credit_amount > 0 then
    if not private.has_store_permission(p_store_id, 'khata.manage') then
      raise exception 'Khata permission required to create a credit bill' using errcode = '42501';
    end if;
    insert into public.khata_accounts$replacement$
  );

  if position('khata.manage' in v_updated) = 0
     or position('Khata permission required to create a credit bill' in v_updated) = 0 then
    raise exception 'POS Khata permission guard was not restored';
  end if;

  execute v_updated;
end
$migration$;

revoke all on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) from public, anon;
grant execute on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) to authenticated;
