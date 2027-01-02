-- Restore the dev lookup and pending-offer uniqueness indexes in production.
-- Safe to replay: both indexes are created only when absent.
-- Preflight confirmed no duplicate proposed supplier/retailer pairs in either environment.
CREATE INDEX IF NOT EXISTS product_skus_barcode_idx
  ON public.product_skus USING btree (barcode)
  WHERE (barcode IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS supplier_retailer_trade_terms_one_proposal_idx
  ON public.supplier_retailer_trade_terms USING btree (supplier_organization_id, retailer_organization_id)
  WHERE (status = 'proposed'::text);
