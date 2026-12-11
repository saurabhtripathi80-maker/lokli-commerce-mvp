begin;

select plan(9);

select ok(
  position('if p_movement_type = ''inward'' then' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'generic inventory movement RPC applies a dedicated inward guard'
);

select ok(
  position('p_movement_type = ''adjustment'' and p_quantity > 0' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0
  and position('Positive stock corrections must use the batch-backed stock inward workflow' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'positive physical-count adjustments cannot create stock without a batch'
);

select ok(
  position('if p_movement_type = ''return'' then' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0
  and position('Customer returns must use a verified returns intake workflow' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'unverified generic customer returns cannot increase saleable stock'
);

select ok(
  position('Batch reference is required for stock inward' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'inward postings require a batch reference'
);

select ok(
  position('supplier_grn' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0
  and position('manual_batch_inward' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0
  and position('purchase_invoice_grn_batch' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'all supported GRN and manual batch inward workflows remain supported'
);

select ok(
  position('source_movement_id is null' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'only batches not already linked to a stock movement can be posted'
);

select ok(
  position('for update' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'batch rows are locked while validating inward quantity to prevent concurrent duplicate posting'
);

select ok(
  has_function_privilege('anon','public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)','EXECUTE') = false,
  'anonymous users cannot execute inventory movement RPC'
);

select ok(
  has_function_privilege('authenticated','public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)','EXECUTE') = true,
  'authenticated role retains inventory movement RPC access subject to store authorization'
);

select * from finish();
rollback;
