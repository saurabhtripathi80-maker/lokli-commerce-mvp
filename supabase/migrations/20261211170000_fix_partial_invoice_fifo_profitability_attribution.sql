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
  v_old := $old$'store_order', v_order.id,$old$;
  v_new := $new$'pos_sale', v_sale_id,$new$;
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
  v_old := $old$((im.reference_type='pos_sale' and im.reference_id=ps.id and im.movement_type='sale')
    or (im.reference_type='store_order' and im.reference_id=ps.source_store_order_id and im.movement_type='fulfilment'))$old$;
  v_new := $new$(
    (im.reference_type='pos_sale' and im.reference_id=ps.id and im.movement_type in ('sale','fulfilment'))
    or (
      im.reference_type='store_order'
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
      )
    )
  $new$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability movement join predicate; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  -- Keep inconsistent over-consumed groups out of trusted cost coverage and
  -- gross profit. Report the excess separately for operational reconciliation.
  v_old := $old$coalesce(mc.known_cost_paise,0)::bigint known_cost_paise$new$;
  v_new := $new$coalesce(mc.known_cost_paise,0)::bigint known_cost_paise,
   (coalesce(mc.known_quantity,0) > sg.quantity) overconsumed$new$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability item-cost projection; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := $old$
   coalesce(sum(least(quantity,known_quantity)),0)::numeric(14,3) costed_units,
   coalesce(sum(greatest(quantity-known_quantity,0)),0)::numeric(14,3) unknown_cost_units,
   coalesce(sum(case when known_quantity>=quantity then known_cost_paise else 0 end),0)::bigint known_cogs_paise,
   coalesce(sum(case when known_quantity>=quantity then line_total_paise-tax_paise else 0 end),0)::bigint revenue_on_fully_costed_lines_paise,
   count(*) filter(where known_quantity>=quantity)::integer fully_costed_lines,
   count(*) filter(where known_quantity>0 and known_quantity<quantity)::integer partially_costed_lines,
   count(*) filter(where known_quantity=0)::integer uncosted_lines from item_costs
  $old$;
  v_new := $new$
   coalesce(sum(case when overconsumed then 0 else least(quantity,known_quantity) end),0)::numeric(14,3) costed_units,
   coalesce(sum(case when overconsumed then quantity else greatest(quantity-known_quantity,0) end),0)::numeric(14,3) unknown_cost_units,
   coalesce(sum(case when known_quantity=quantity then known_cost_paise else 0 end),0)::bigint known_cogs_paise,
   coalesce(sum(case when known_quantity=quantity then line_total_paise-tax_paise else 0 end),0)::bigint revenue_on_fully_costed_lines_paise,
   count(*) filter(where known_quantity=quantity)::integer fully_costed_lines,
   count(*) filter(where known_quantity>0 and known_quantity<quantity)::integer partially_costed_lines,
   count(*) filter(where known_quantity=0 and not overconsumed)::integer uncosted_lines,
   count(*) filter(where overconsumed)::integer overconsumed_lines,
   coalesce(sum(greatest(known_quantity-quantity,0)),0)::numeric(14,3) overconsumed_units from item_costs
  $new$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability summary aggregation block; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  v_old := $old$'uncosted_lines',uncosted_lines,
  'methodology','FIFO batch cost, ex-GST. Gross profit is reported only for fully costed sale/SKU groups; manual inward batches without recorded cost remain uncosted.')$old$;
  v_new := $new$'uncosted_lines',uncosted_lines,
  'overconsumed_lines',overconsumed_lines,'overconsumed_units',overconsumed_units,
  'reconciliation_required_lines',overconsumed_lines,
  'methodology','FIFO batch cost, ex-GST. Gross profit is reported only for sale/SKU groups with exact known-cost quantity equal to sold quantity. Over-consumed groups are excluded from cost coverage and gross profit and exposed as reconciliation exceptions; manual inward batches without recorded cost remain uncosted.')$new$;
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one profitability result payload; found %', v_count;
  end if;
  v_def := pg_catalog.replace(v_def, v_old, v_new);

  execute v_def;
end;
$migration$;

commit;
