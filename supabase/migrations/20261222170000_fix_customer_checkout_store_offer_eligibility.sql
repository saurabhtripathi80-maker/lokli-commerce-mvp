-- Store-owned published offers are the checkout source of truth.
-- Retailer-created products do not necessarily have a separate retailer_assortments row.
-- Remove only the stale assortment join from the existing checkout validator.
DO $migration$
DECLARE
  v_definition text;
  v_join_token text := E'join public.retailer_assortments ra\n    on ra.retailer_organization_id = s.organization_id and ra.sku_id = sku.id';
  v_status_token text := 'and ra.status in (''selected'', ''active'')';
  v_join_count integer;
  v_status_count integer;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.place_lokli_checkout(uuid,text)'::regprocedure
  );

  v_join_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_join_token, ''))
  ) / pg_catalog.length(v_join_token);
  v_status_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_status_token, ''))
  ) / pg_catalog.length(v_status_token);

  IF v_join_count = 0 AND v_status_count = 0 THEN
    -- Already corrected; keep the migration safe to replay.
    RETURN;
  END IF;

  IF v_join_count <> 2 OR v_status_count <> 2 THEN
    RAISE EXCEPTION
      'Unexpected checkout validator definition (assortment joins %, predicates %); refusing an unsafe rewrite',
      v_join_count, v_status_count;
  END IF;

  v_definition := pg_catalog.replace(v_definition, v_join_token, '');
  v_definition := pg_catalog.replace(v_definition, v_status_token, '');

  IF pg_catalog.position('retailer_assortments' IN v_definition) > 0
     OR pg_catalog.position('ra.status' IN v_definition) > 0 THEN
    RAISE EXCEPTION 'Checkout validator still contains the obsolete retailer assortment dependency';
  END IF;

  EXECUTE v_definition;
END;
$migration$;
