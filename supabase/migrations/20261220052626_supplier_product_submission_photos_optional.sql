-- Supplier product submissions can be created during testing without mandatory pack photos.
alter table public.product_catalog_submissions
  alter column front_image_path drop not null,
  alter column back_image_path drop not null;
