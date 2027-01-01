-- Trade-term writes and responses must go through the validated RPCs.
-- The legacy direct-write policies referenced columns that are not part of the
-- current production table shape and bypass the newer workflow contract.
drop policy if exists supplier_retailer_terms_supplier_insert on public.supplier_retailer_trade_terms;
drop policy if exists supplier_retailer_terms_retailer_respond on public.supplier_retailer_trade_terms;
