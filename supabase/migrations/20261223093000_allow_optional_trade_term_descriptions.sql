-- The trade-terms proposal RPC accepts optional freight and returns descriptions.
-- Keep the table contract consistent with that RPC and with production's existing schema.
ALTER TABLE public.supplier_retailer_trade_terms
  ALTER COLUMN freight_terms DROP NOT NULL,
  ALTER COLUMN returns_policy DROP NOT NULL;
