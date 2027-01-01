-- The unified business-submission policy already covers authorized retailer
-- store managers and supplier managers. Remove the older duplicate retailer-only
-- policy so dev and production use one consistent authorization path.
drop policy if exists product_catalog_submissions_insert_store_managers
  on public.product_catalog_submissions;
