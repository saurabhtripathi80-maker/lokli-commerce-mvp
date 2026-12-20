-- Validate area/state coupon eligibility against the address selected for this checkout,
-- not the customer's default address.
do $migration$
declare
  v_definition text;
  v_old text := 'from public.customer_addresses where user_id=v_user order by is_default desc,created_at desc limit 1;';
  v_new text := 'from public.customer_addresses where id=p_address_id and user_id=v_user;';
begin
  select pg_catalog.pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure)
    into v_definition;
  if pg_catalog.position(v_old in v_definition) = 0 then
    raise exception 'Expected coupon address lookup was not found; refusing to alter checkout function';
  end if;
  if pg_catalog.position(v_new in v_definition) > 0 then
    raise exception 'Selected-address coupon validation is already installed';
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$migration$;
