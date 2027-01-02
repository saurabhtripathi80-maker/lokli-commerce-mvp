-- Remove a duplicate non-unique index on lokli_product_id.
-- supplier_product_mapping_product_idx is retained in both environments.
DROP INDEX IF EXISTS public.supplier_product_catalogue_mappings_product_idx;
