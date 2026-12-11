-- Bind partial COD fulfilment consumption to the exact POS invoice and
-- make the FIFO profitability RPC reject over-consumed sale/SKU groups.
-- This migration patches the two existing SECURITY DEFINER function bodies
-- while preserving their signatures, owners, grants and surrounding workflow.
begin;

do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
  v_count integer;
begin
  -- Each partial invoice owns its own fulfilment movement. The movement's
  -- reference now points to the POS sale rather than the shared store order.
  v_def := pg_catalog.pg_get_functiondef(
    'private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure
  );
  v_old := $oldfrag$'store_order', v_order.id,$oldfrag$;
  v_new := $newfrag$'pos_sale', v_sale_id,$newfrag$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one partial-bill store-order movement reference; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);
  execute v_def;

  -- Exact POS-sale references are preferred. Legacy partial-bill movements
  -- are mapped by their immutable sale-number note. Older non-partial order
  -- fulfilment movements are attributed only when the order has one completed
  -- POS sale, preventing ambiguous multi-invoice reuse.
  v_def := pg_catalog.pg_get_functiondef(
    'public.get_lokli_store_profitability_report(uuid,date,date)'::regprocedure
  );
  -- Include partial-invoice fulfilment movements already rebound to pos_sale.
  v_old := $oldfrag$im.reference_type='pos_sale' and im.reference_id=ps.id and im.movement_type='sale'$oldfrag$;
  v_new := $newfrag$im.reference_type='pos_sale' and im.reference_id=ps.id and im.movement_type in ('sale','fulfilment')$newfrag$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one exact POS-sale movement predicate; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  -- Replace only the stable store-order predicate, not the surrounding
  -- formatting-sensitive boolean expression.
  v_old := $oldfrag$im.reference_type='store_order' and im.reference_id=ps.source_store_order_id and im.movement_type='fulfilment'$oldfrag$;
  v_new := $newfrag$im.reference_type='store_order'
      and im.reference_id=ps.source_store_order_id
      and im.movement_type='fulfilment'
      and (
        im.note = 'Partial POS bill ' || ps.sale_number || ' consumed reserved stock'
        or (
          coalesce(im.note, '') not like 'Partial POS bill % consumed reserved stock'
          and not exists (
            select 1
            from public.pos_sales other_sale
            where other_sale.store_id=ps.store_id
              and other_sale.source_store_order_id=ps.source_store_order_id
              and other_sale.status='completed'
              and other_sale.id<>ps.id
          )
        )
      )$newfrag$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability movement join predicate; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  -- Keep inconsistent over-consumed groups out of trusted cost coverage and
  -- gross profit. Report the excess separately for operational reconciliation.
  v_old := $oldfrag$coalesce(mc.known_cost_paise,0)::bigint known_cost_paise$oldfrag$;
  v_new := $newfrag$coalesce(mc.known_cost_paise,0)::bigint known_cost_paise,
   (coalesce(mc.known_quantity,0) > sg.quantity) overconsumed$newfrag$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability item-cost projection; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  -- Replace individual stable SQL expressions rather than a whitespace-sensitive
  -- multi-line block from pg_get_functiondef().
  v_old := 'coalesce(sum(least(quantity,known_quantity)),0)::numeric(14,3) costed_units';
  v_new := 'coalesce(sum(case when overconsumed then 0 else least(quantity,known_quantity) end),0)::numeric(14,3) costed_units';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one profitability costed-units expression; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := 'coalesce(sum(greatest(quantity-known_quantity,0)),0)::numeric(14,3) unknown_cost_units';
  v_new := 'coalesce(sum(case when overconsumed then quantity else greatest(quantity-known_quantity,0) end),0)::numeric(14,3) unknown_cost_units';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one profitability unknown-cost expression; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := 'coalesce(sum(case when known_quantity>=quantity then known_cost_paise else 0 end),0)::bigint known_cogs_paise';
  v_new := 'coalesce(sum(case when known_quantity=quantity then known_cost_paise else 0 end),0)::bigint known_cogs_paise';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one profitability COGS expression; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := 'coalesce(sum(case when known_quantity>=quantity then line_total_paise-tax_paise else 0 end),0)::bigint revenue_on_fully_costed_lines_paise';
  v_new := 'coalesce(sum(case when known_quantity=quantity then line_total_paise-tax_paise else 0 end),0)::bigint revenue_on_fully_costed_lines_paise';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one profitability revenue expression; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := 'count(*) filter(where known_quantity>=quantity)::integer fully_costed_lines';
  v_new := 'count(*) filter(where known_quantity=quantity)::integer fully_costed_lines';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one profitability fully-costed count; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := 'count(*) filter(where known_quantity=0)::integer uncosted_lines from item_costs';
  v_new := 'count(*) filter(where known_quantity=0 and not overconsumed)::integer uncosted_lines, count(*) filter(where overconsumed)::integer overconsumed_lines, coalesce(sum(greatest(known_quantity-quantity,0)),0)::numeric(14,3) overconsumed_units from item_costs';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one profitability exception summary tail; found %', v_count; end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := chr(39)||'uncosted_lines'||chr(39)||',uncosted_lines,'||E'\n  '||
    chr(39)||'methodology'||chr(39)||','||chr(39)||
    'FIFO batch cost, ex-GST. Gross profit is reported only for fully costed sale/SKU groups; manual inward batches without recorded cost remain uncosted.'||chr(39)||')';
  v_new := chr(39)||'uncosted_lines'||chr(39)||',uncosted_lines,'||E'\n  '||
    chr(39)||'overconsumed_lines'||chr(39)||',overconsumed_lines,'||chr(39)||
    'overconsumed_units'||chr(39)||',overconsumed_units,'||chr(39)||
    'reconciliation_required_lines'||chr(39)||',overconsumed_lines,'||E'\n  '||
    chr(39)||'methodology'||chr(39)||','||chr(39)||
    'FIFO batch cost, ex-GST. Gross profit is reported only for sale/SKU groups with exact known-cost quantity equal to sold quantity. Over-consumed groups are excluded from cost coverage and gross profit and exposed as reconciliation exceptions; manual inward batches without recorded cost remain uncosted.'||chr(39)||')';
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability result payload; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  execute v_def;
end;
$migration$;

commit;
