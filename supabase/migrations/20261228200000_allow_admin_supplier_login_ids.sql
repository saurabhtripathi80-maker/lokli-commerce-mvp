-- Admin-issued supplier Login IDs may be 4–32 characters and may include dot, underscore or hyphen.
-- Existing automatically generated 9-character IDs remain valid.
ALTER TABLE public.supplier_login_accounts
  DROP CONSTRAINT IF EXISTS supplier_login_accounts_username_check;

ALTER TABLE public.supplier_login_accounts
  ADD CONSTRAINT supplier_login_accounts_username_check
  CHECK (username ~ '^[A-Z0-9._-]{4,32}$');
