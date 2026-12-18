do $migration$
declare
  v_definition text;
  v_updated text;
begin
  select pg_catalog.pg_get_functiondef(p.oid)
    into v_definition
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'create_lokli_pos_sale'
    and pg_catalog.pg_get_function_identity_arguments(p.oid) =
      'p_store_id uuid, p_request_id uuid, p_items jsonb, p_payments jsonb, p_customer_note text, p_customer_id uuid, p_credit_due_date date';

  if v_definition is null then
    raise exception 'Expected create_lokli_pos_sale signature was not found';
  end if;

  if pg_catalog.strpos(v_definition, $old$
  where s.id = p_store_id
    and s.status = 'active'
    and o.status = 'active'
    and o.organization_type = 'retailer'
  for share of s, o;
$old$) = 0 then
    raise exception 'Expected retailer activation guard not found; refusing to alter POS function';
  end if;

  v_updated := pg_catalog.replace(v_definition, $old$
  where s.id = p_store_id
    and s.status = 'active'
    and o.status = 'active'
    and o.organization_type = 'retailer'
  for share of s, o;
$old$, $new$
  where s.id = p_store_id
    and s.status in ('active', 'draft')
    and o.status in ('active', 'pending')
    and o.organization_type = 'retailer'
  for share of s, o;
$new$);

  execute v_updated;
end;
$migration$;