-- Preserve image verification metadata and support exact duplicate-photo review.
alter table public.product_catalog_submissions
  add column if not exists front_image_sha256 text,
  add column if not exists back_image_sha256 text,
  add column if not exists front_image_width integer,
  add column if not exists front_image_height integer,
  add column if not exists back_image_width integer,
  add column if not exists back_image_height integer;

alter table public.product_catalog_submissions
  drop constraint if exists product_catalog_submissions_front_hash_check,
  add constraint product_catalog_submissions_front_hash_check
    check (front_image_sha256 is null or front_image_sha256 ~ '^[0-9a-f]{64}$'),
  drop constraint if exists product_catalog_submissions_back_hash_check,
  add constraint product_catalog_submissions_back_hash_check
    check (back_image_sha256 is null or back_image_sha256 ~ '^[0-9a-f]{64}$'),
  drop constraint if exists product_catalog_submissions_image_dimensions_check,
  add constraint product_catalog_submissions_image_dimensions_check
    check (
      (front_image_width is null or front_image_width between 1 and 12000)
      and (front_image_height is null or front_image_height between 1 and 12000)
      and (back_image_width is null or back_image_width between 1 and 12000)
      and (back_image_height is null or back_image_height between 1 and 12000)
    );

create index if not exists product_catalog_submissions_front_hash_idx
  on public.product_catalog_submissions(front_image_sha256)
  where front_image_sha256 is not null;
create index if not exists product_catalog_submissions_back_hash_idx
  on public.product_catalog_submissions(back_image_sha256)
  where back_image_sha256 is not null;
