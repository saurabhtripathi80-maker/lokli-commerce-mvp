-- Lokli India-first catalogue taxonomy and provenance-aware import staging.
-- Imported records stay staged until a Lokli platform admin approves them.
-- External images are never copied into product-media unless their reuse licence is verified.

insert into public.product_categories (name, slug, parent_id, is_active)
values
 ('Grocery & Staples','grocery-staples',null,true),
 ('Packaged Foods','packaged-foods',null,true),
 ('Snacks & Confectionery','snacks-confectionery',null,true),
 ('Dairy & Bakery','dairy-bakery',null,true),
 ('Beverages','beverages',null,true),
 ('Personal Care','personal-care',null,true),
 ('Household Care','household-care',null,true),
 ('Baby & Kids','baby-kids',null,true),
 ('Pet Care','pet-care',null,true),
 ('Home & Kitchen','home-kitchen',null,true),
 ('Pooja & Festive','pooja-festive',null,true),
 ('Stationery & Office','stationery-office',null,true)
on conflict (slug) do update set name=excluded.name,is_active=true,updated_at=now();

with category_tree(parent_slug,name,slug) as (
 values
 ('grocery-staples','Rice & Rice Products','rice-rice-products'),
 ('grocery-staples','Atta & Flour','atta-flour'),
 ('grocery-staples','Pulses & Dals','pulses-dals'),
 ('grocery-staples','Edible Oils & Ghee','edible-oils-ghee'),
 ('grocery-staples','Sugar & Salt','sugar-salt'),
 ('grocery-staples','Spices & Masala','spices-masala'),
 ('grocery-staples','Dry Fruits & Nuts','dry-fruits-nuts'),
 ('packaged-foods','Breakfast & Cereals','breakfast-cereals'),
 ('packaged-foods','Noodles & Pasta','noodles-pasta'),
 ('packaged-foods','Ready to Cook & Eat','ready-to-cook-eat'),
 ('packaged-foods','Sauces & Spreads','sauces-spreads'),
 ('packaged-foods','Pickles & Chutneys','pickles-chutneys'),
 ('snacks-confectionery','Chips & Namkeen','chips-namkeen'),
 ('snacks-confectionery','Biscuits & Cookies','biscuits-cookies'),
 ('snacks-confectionery','Chocolates & Candies','chocolates-candies'),
 ('snacks-confectionery','Traditional Indian Snacks','traditional-indian-snacks'),
 ('dairy-bakery','Milk & Dairy','milk-dairy'),
 ('dairy-bakery','Bread & Bakery','bread-bakery'),
 ('dairy-bakery','Eggs','eggs'),
 ('beverages','Tea & Coffee','tea-coffee'),
 ('beverages','Juices & Soft Drinks','juices-soft-drinks'),
 ('beverages','Packaged Water','packaged-water'),
 ('personal-care','Hair Care','hair-care'),
 ('personal-care','Skin Care','skin-care'),
 ('personal-care','Oral Care','oral-care'),
 ('personal-care','Bath & Body','bath-body'),
 ('personal-care','Shaving & Grooming','shaving-grooming'),
 ('household-care','Laundry Care','laundry-care'),
 ('household-care','Dishwashing','dishwashing'),
 ('household-care','Surface & Toilet Cleaners','surface-toilet-cleaners'),
 ('household-care','Air Fresheners','air-fresheners'),
 ('baby-kids','Diapers & Wipes','diapers-wipes'),
 ('baby-kids','Baby Food','baby-food'),
 ('baby-kids','Baby Bath & Care','baby-bath-care'),
 ('pet-care','Pet Food','pet-food'),
 ('pet-care','Pet Hygiene & Care','pet-hygiene-care'),
 ('home-kitchen','Kitchen Essentials','kitchen-essentials'),
 ('home-kitchen','Storage & Organization','storage-organization'),
 ('home-kitchen','Cleaning Tools','cleaning-tools'),
 ('pooja-festive','Pooja Essentials','pooja-essentials'),
 ('pooja-festive','Festive Supplies','festive-supplies'),
 ('stationery-office','School Stationery','school-stationery'),
 ('stationery-office','Office Supplies','office-supplies')
)
insert into public.product_categories(name,slug,parent_id,is_active)
select t.name,t.slug,p.id,true
from category_tree t
join public.product_categories p on p.slug=t.parent_slug
on conflict(slug) do update set name=excluded.name,parent_id=excluded.parent_id,is_active=true,updated_at=now();

create table if not exists public.product_catalog_import_batches (
 id uuid primary key default gen_random_uuid(),
 source_name text not null check(length(btrim(source_name)) between 2 and 160),
 source_url text not null check(source_url ~ '^https?://'),
 source_terms_url text null check(source_terms_url is null or source_terms_url ~ '^https?://'),
 data_license text not null check(length(btrim(data_license)) between 2 and 120),
 image_license text null,
 attribution_text text not null check(length(btrim(attribution_text)) between 2 and 1000),
 share_alike_required boolean not null default false,
 terms_reviewed_at timestamptz null,
 snapshot_date date null,
 import_scope text not null default 'India packaged retail products',
 status text not null default 'draft' check(status in('draft','reviewing','completed','cancelled')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists product_catalog_import_batches_created_idx
 on public.product_catalog_import_batches(created_at desc);
alter table public.product_catalog_import_batches enable row level security;
revoke all on public.product_catalog_import_batches from anon;
grant select,insert,update on public.product_catalog_import_batches to authenticated;
drop policy if exists product_catalog_import_batches_admin_all on public.product_catalog_import_batches;
create policy product_catalog_import_batches_admin_all on public.product_catalog_import_batches
 for all to authenticated using(private.is_platform_admin())
 with check(private.is_platform_admin());

create table if not exists public.product_catalog_import_rows (
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.product_catalog_import_batches(id) on delete cascade,
 source_record_key text not null check(length(btrim(source_record_key)) between 1 and 200),
 raw_payload jsonb not null default '{}'::jsonb,
 product_title text null,
 brand_name text null,
 barcode text null,
 pack_size_label text null,
 quantity_unit text null,
 pack_quantity numeric null check(pack_quantity is null or pack_quantity>0),
 mrp_paise bigint null check(mrp_paise is null or mrp_paise>=0),
 gst_rate numeric(5,2) null check(gst_rate is null or gst_rate between 0 and 100),
 hsn_code text null,
 category_id uuid null references public.product_categories(id) on delete set null,
 image_source_url text null check(image_source_url is null or image_source_url ~ '^https?://'),
 image_license text null,
 image_attribution text null,
 image_license_verified boolean not null default false,
 data_license text not null,
 validation_status text not null default 'pending'
  check(validation_status in('pending','valid','needs_review','approved','rejected','duplicate')),
 validation_errors jsonb not null default '[]'::jsonb,
 approved_product_id uuid null references public.products(id) on delete set null,
 approved_sku_id uuid null references public.product_skus(id) on delete set null,
 reviewed_by uuid null references auth.users(id) on delete set null,
 reviewed_at timestamptz null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(batch_id,source_record_key)
);
create index if not exists product_catalog_import_rows_batch_status_idx
 on public.product_catalog_import_rows(batch_id,validation_status);
create index if not exists product_catalog_import_rows_barcode_idx
 on public.product_catalog_import_rows(barcode) where barcode is not null;
alter table public.product_catalog_import_rows enable row level security;
revoke all on public.product_catalog_import_rows from anon;
grant select,insert,update on public.product_catalog_import_rows to authenticated;
drop policy if exists product_catalog_import_rows_admin_all on public.product_catalog_import_rows;
create policy product_catalog_import_rows_admin_all on public.product_catalog_import_rows
 for all to authenticated using(private.is_platform_admin())
 with check(private.is_platform_admin());

comment on table public.product_catalog_import_batches is
 'Admin-only source and licence register for bulk product master imports. Source terms must be reviewed before import.';
comment on table public.product_catalog_import_rows is
 'Admin-only staging queue. No staged record becomes public catalogue data until validation and explicit approval.';
comment on column public.product_catalog_import_rows.image_license_verified is
 'Must be true before an external image may be copied into the public product-media bucket.';
