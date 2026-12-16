begin;

-- The active category read policy already exists from the catalogue foundation.
-- Remove the duplicate identical policy while preserving public/authenticated
-- read access to active categories.
drop policy if exists product_categories_active_read on public.product_categories;

commit;
