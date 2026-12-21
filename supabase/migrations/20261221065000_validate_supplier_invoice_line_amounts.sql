do $migration$
declare
  v_definition text;
  v_updated text;
  v_oid regprocedure := 'private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure;
  v_price_flag text := '    if v_rate<>v_poi.unit_price_paise or v_taxable<>round(v_qty*v_rate)::bigint then';
  v_items_guard text := '  if coalesce(jsonb_typeof(p_items),'''')<>''array'' or jsonb_array_length(p_items)=0 then raise exception ''Invoice must contain at least one item''; end if;';
begin
  select pg_get_functiondef(v_oid::oid) into v_definition;

  if position('invoice quantity multiplied by invoice unit rate' in lower(v_definition)) > 0
     and position('abs(coalesce(p_round_off_paise,0))>100' in lower(v_definition)) > 0 then
    return;
  end if;

  v_updated := v_definition;

  if position('invoice quantity multiplied by invoice unit rate' in lower(v_updated)) = 0 then
    if position(v_price_flag in v_updated) = 0 then
      raise exception 'Expected invoice price variance check not found; refusing unsafe rewrite';
    end if;
    v_updated := replace(v_updated, v_price_flag,
      '    if abs(v_taxable-round(v_qty*v_rate)::bigint)>1 then raise exception ''Taxable amount must equal invoice quantity multiplied by invoice unit rate (±1 paisa tolerance)''; end if;' || E'\n' ||
      '    if v_rate<>v_poi.unit_price_paise then');
  end if;

  if position('abs(coalesce(p_round_off_paise,0))>100' in lower(v_updated)) = 0 then
    if position(v_items_guard in v_updated) = 0 then
      raise exception 'Expected invoice item-array validation not found; refusing unsafe round-off guard insertion';
    end if;
    v_updated := replace(v_updated, v_items_guard,
      v_items_guard || E'\n' ||
      '  if abs(coalesce(p_round_off_paise,0))>100 then raise exception ''Invoice round-off cannot exceed ₹1.00''; end if;');
  end if;

  if v_updated = v_definition
     or position('invoice quantity multiplied by invoice unit rate' in lower(v_updated)) = 0
     or position('abs(coalesce(p_round_off_paise,0))>100' in lower(v_updated)) = 0 then
    raise exception 'Invoice arithmetic guard insertion failed; refusing unsafe function rewrite';
  end if;

  execute v_updated;
end;
$migration$;
