-- Serialize price-list revision allocation for the same supplier, retailer scope and name.
-- Without this lock, concurrent first publications can both calculate revision 1
-- before either inserts, causing a unique-index failure for an otherwise valid request.
do $migration$
declare
  v_definition text;
  v_updated text;
  v_needle text := $needle$ select id into v_previous from public.supplier_price_lists
$needle$;
  v_replacement text := $replacement$ perform pg_advisory_xact_lock(
  hashtextextended(
    p_supplier_organization_id::text || ':' ||
    coalesce(p_retailer_organization_id::text, 'global') || ':' ||
    lower(btrim(p_list_name)),
    0
  )
 );
 select id into v_previous from public.supplier_price_lists
$replacement$;
begin
  select pg_get_functiondef(
    'private.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)'::regprocedure
  ) into v_definition;

  if position(v_needle in v_definition) = 0 then
    raise exception 'Expected supplier price-list revision allocation point was not found';
  end if;

  v_updated := replace(v_definition, v_needle, v_replacement);
  if v_updated = v_definition then
    raise exception 'Supplier price-list concurrency guard was not inserted';
  end if;

  execute v_updated;
end
$migration$;
