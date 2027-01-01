-- Keep supplier onboarding field validation consistent across Dev and Production.
-- These fields remain optional; NULL values continue to pass the CHECK constraints.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'supplier_onboarding_details_business_type_check'
      AND conrelid = 'public.supplier_onboarding_details'::regclass
  ) THEN
    ALTER TABLE public.supplier_onboarding_details
      ADD CONSTRAINT supplier_onboarding_details_business_type_check
      CHECK (
        business_type IS NULL
        OR business_type = ANY (ARRAY[
          'manufacturer',
          'distributor_supplier',
          'manufacturer_distributor'
        ]::text[])
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'supplier_onboarding_details_connection_model_check'
      AND conrelid = 'public.supplier_onboarding_details'::regclass
  ) THEN
    ALTER TABLE public.supplier_onboarding_details
      ADD CONSTRAINT supplier_onboarding_details_connection_model_check
      CHECK (
        connection_model = ANY (ARRAY[
          'direct_retailers',
          'through_distributors',
          'both',
          'admin_assigned'
        ]::text[])
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'supplier_onboarding_details_dispatch_responsibility_check'
      AND conrelid = 'public.supplier_onboarding_details'::regclass
  ) THEN
    ALTER TABLE public.supplier_onboarding_details
      ADD CONSTRAINT supplier_onboarding_details_dispatch_responsibility_check
      CHECK (
        dispatch_responsibility = ANY (ARRAY[
          'self_dispatch',
          'assigned_distributor'
        ]::text[])
      );
  END IF;
END
$$;
