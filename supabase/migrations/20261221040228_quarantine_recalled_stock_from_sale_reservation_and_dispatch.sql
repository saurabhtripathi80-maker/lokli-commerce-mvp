do $migration$
declare
  v_guard text := pg_catalog.pg_get_functiondef('private.guard_lokli_expired_batch_stock()'::regprocedure);
  v_consume text := pg_catalog.pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure);
  v_dispatch text := pg_catalog.pg_get_functiondef('private.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text)'::regprocedure);
begin
  if position('v_recalled_batches' in v_guard) = 0 then
    v_guard := replace(v_guard,
      ' v_valid_available numeric(14,3);',
      ' v_valid_available numeric(14,3);' || E'\n v_recalled_batches numeric(14,3);');
    v_guard := replace(v_guard,
      ' v_valid_available:=greatest(0,v_on_hand_before-v_reserved_before+v_reserved_consumed-v_expired_batches);',
      E' select coalesce(sum(b.remaining_quantity),0) into v_recalled_batches\n' ||
      ' from public.inventory_batches b' || E'\n' ||
      ' join public.supplier_product_recall_lots rl on rl.source_type=''retailer_inventory'' and rl.source_record_id=b.id' || E'\n' ||
      ' where b.store_id=new.store_id and b.sku_id=new.sku_id and b.remaining_quantity>0' || E'\n' ||
      ' and rl.status not in (''returned'',''cleared'');' || E'\n' ||
      ' v_valid_available:=greatest(0,v_on_hand_before-v_reserved_before+v_reserved_consumed-v_expired_batches-v_recalled_batches);');
    if position('v_recalled_batches' in v_guard) = 0 then
      raise exception 'Could not safely patch inventory movement recall guard';
    end if;
    execute v_guard;
  end if;
  if position('rl.source_type=''retailer_inventory''' in v_consume) = 0 then
    v_consume := replace(v_consume,
      '      and b.remaining_quantity > 0',
      '      and b.remaining_quantity > 0' || E'\n' ||
      '      and not exists (' || E'\n' ||
      '        select 1 from public.supplier_product_recall_lots rl' || E'\n' ||
      '        where rl.source_type=''retailer_inventory'' and rl.source_record_id=b.id' || E'\n' ||
      '          and rl.status not in (''returned'',''cleared'')' || E'\n' ||
      '      )');
    if position('rl.source_type=''retailer_inventory''' in v_consume) = 0 then
      raise exception 'Could not safely patch inventory batch consumption';
    end if;
    execute v_consume;
  end if;
  if position('rl.source_type=''supplier_warehouse''' in v_dispatch) = 0 then
    v_dispatch := replace(v_dispatch,
      '    and s.available_quantity>s.reserved_quantity',
      '    and s.available_quantity>s.reserved_quantity' || E'\n' ||
      '    and not exists (' || E'\n' ||
      '     select 1 from public.supplier_product_recall_lots rl' || E'\n' ||
      '     where rl.source_type=''supplier_warehouse'' and rl.source_record_id=s.id' || E'\n' ||
      '       and rl.status not in (''returned'',''cleared'')' || E'\n' ||
      '    )');
    if position('rl.source_type=''supplier_warehouse''' in v_dispatch) = 0 then
      raise exception 'Could not safely patch supplier dispatch stock allocation';
    end if;
    execute v_dispatch;
  end if;
end;
$migration$;
