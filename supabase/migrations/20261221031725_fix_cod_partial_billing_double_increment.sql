-- The pos_sale_items AFTER INSERT trigger is the single source of truth for billed_quantity.
-- Remove the duplicate increment from the COD partial-sale function.
do $migration$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure
  );

  v_updated := pg_catalog.replace(
    v_definition,
    '        billed_quantity = oi.billed_quantity + (v_item.value->>''quantity'')::numeric,' || chr(10),
    ''
  );

  v_updated := pg_catalog.replace(
    v_updated,
    'when oi.billed_quantity + (v_item.value->>''quantity'')::numeric >= oi.accepted_quantity then ''billed''',
    'when oi.billed_quantity >= oi.accepted_quantity then ''billed'''
  );

  if v_updated = v_definition
     or position('billed_quantity = oi.billed_quantity + (v_item.value->>''quantity'')::numeric' in v_updated) > 0
     or position('oi.billed_quantity + (v_item.value->>''quantity'')::numeric >= oi.accepted_quantity' in v_updated) > 0
     or position('when oi.billed_quantity >= oi.accepted_quantity then ''billed''' in v_updated) = 0 then
    raise exception 'Could not safely remove duplicate COD billed-quantity increment';
  end if;

  execute v_updated;
end
$migration$;
