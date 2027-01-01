-- Keep the deprecated exact-stock catalogue RPC private.
-- Customer clients use get_lokli_marketplace_store_catalog_v2 instead.
REVOKE ALL ON FUNCTION public.get_lokli_marketplace_store_catalog(uuid)
FROM PUBLIC, anon, authenticated;
