-- Keep database defaults aligned with the SupplierTradeTermsPanel defaults.
-- Runtime RPCs still validate and explicitly persist the submitted values.
-- This changes defaults only; it does not rewrite existing commercial terms.
ALTER TABLE public.supplier_retailer_trade_terms
  ALTER COLUMN status SET DEFAULT 'pending',
  ALTER COLUMN payment_mode SET DEFAULT 'cash',
  ALTER COLUMN freight_terms SET DEFAULT 'supplier_included',
  ALTER COLUMN returns_policy SET DEFAULT 'damaged_only';
