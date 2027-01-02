do $migration$
declare
  v_definition text;
  v_updated text;
  v_oid regprocedure := 'private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure;
  v_declaration text := '  v_gst numeric(5,2);';
  v_tax_guard text := '    if (v_cgst=0)<>(v_sgst=0) or (v_igst>0 and (v_cgst>0 or v_sgst>0)) then raise exception ''Use either CGST+SGST or IGST for each invoice line''; end if;';
begin
  select pg_get_functiondef(v_oid::oid) into v_definition;

  if position('v_expected_tax := round(v_taxable*v_gst/100)::bigint' in lower(v_definition)) > 0 then
    return;
  end if;

  if position(v_declaration in v_definition) = 0 then
    raise exception 'Expected GST variable declaration not found; refusing unsafe invoice function rewrite';
  end if;
  v_updated := replace(v_definition, v_declaration,
    v_declaration || E'\n  v_expected_tax bigint;\n  v_expected_cgst bigint;');

  if position(v_tax_guard in v_updated) = 0 then
    raise exception 'Expected invoice tax-shape guard not found; refusing unsafe invoice function rewrite';
  end if;

  v_updated := replace(v_updated, v_tax_guard, v_tax_guard || E'
    v_expected_tax:=round(v_taxable*v_gst/100)::bigint;
    if v_igst>0 or (v_cgst=0 and v_sgst=0) then
      if v_cgst<>0 or v_sgst<>0 or abs(v_igst-v_expected_tax)>1 then
        raise exception ''IGST amount does not match taxable value and GST rate (±1 paisa tolerance)'';
      end if;
    else
      v_expected_cgst:=round(v_expected_tax::numeric/2)::bigint;
      if v_igst<>0
        or abs((v_cgst+v_sgst)-v_expected_tax)>1
        or abs(v_cgst-v_expected_cgst)>1
        or abs(v_sgst-(v_expected_tax-v_expected_cgst))>1 then
        raise exception ''CGST and SGST must match the GST rate as an equal split (±1 paisa tolerance)'';
      end if;
    end if;');

  if v_updated = v_definition or position('v_expected_tax:=round(v_taxable*v_gst/100)::bigint' in lower(v_updated)) = 0 then
    raise exception 'GST arithmetic guard insertion failed; refusing unsafe invoice function rewrite';
  end if;

  execute v_updated;
end;
$migration$;
