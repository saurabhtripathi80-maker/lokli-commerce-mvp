-- Retailer first-store provisioning is a narrowly scoped authenticated RPC.
-- The invoker-side INSERT RLS check on organizations rejects this nested,
-- multi-row onboarding transaction in production. Run only this provisioning
-- RPC as its owner; auth.uid() remains mandatory and is the sole creator ID.
-- All other retailer data access continues to use RLS and store-level guards.
ALTER FUNCTION public.create_lokli_retailer_store(
  text, text, text, text, text, text, text, text, text, text, numeric
) SECURITY DEFINER;

ALTER FUNCTION public.create_lokli_retailer_store(
  text, text, text, text, text, text, text, text, text, text, numeric
) SET search_path TO '';

REVOKE ALL ON FUNCTION public.create_lokli_retailer_store(
  text, text, text, text, text, text, text, text, text, text, numeric
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_lokli_retailer_store(
  text, text, text, text, text, text, text, text, text, text, numeric
) TO authenticated;
