-- Normalize the name of the supplier relationship uniqueness constraint.
-- Both environments already enforce the same UNIQUE key; this is metadata-only.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.retailer_supplier_relationships'::regclass
      AND conname = 'retailer_supplier_relationshi_buyer_organization_id_supplie_key'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.retailer_supplier_relationships'::regclass
      AND conname = 'retailer_supplier_relationships_buyer_supplier_key'
  ) THEN
    ALTER TABLE public.retailer_supplier_relationships
      RENAME CONSTRAINT retailer_supplier_relationshi_buyer_organization_id_supplie_key
      TO retailer_supplier_relationships_buyer_supplier_key;
  END IF;
END
$$;
