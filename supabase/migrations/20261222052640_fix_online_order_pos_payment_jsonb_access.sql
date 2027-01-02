-- Correct the payment JSONB variable access in online-order POS billing.
-- Production previously used composite-field syntax on a scalar jsonb variable.
-- The replacement is safe on already-correct environments and fails closed on unknown definitions.
do $migration$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure
  );

  v_updated := pg_catalog.replace(v_definition, 'v_payment.value->>', 'v_payment->>');

  if position('v_payment.value->>' in v_updated) > 0
     or position('v_payment->>''method''' in v_updated) = 0
     or position('v_payment->>''amount_paise''' in v_updated) = 0
     or position('v_payment->>''reference_note''' in v_updated) = 0 then
    raise exception 'Online-order POS payment JSONB access does not match the expected implementation';
  end if;

  if v_updated <> v_definition then
    execute v_updated;
  end if;
end
$migration$;
