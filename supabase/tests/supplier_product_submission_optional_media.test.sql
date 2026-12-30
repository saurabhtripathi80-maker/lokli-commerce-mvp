begin;
select plan(6);

select ok(
  (select is_nullable='YES' from information_schema.columns where table_schema='public' and table_name='product_catalog_submissions' and column_name='front_image_path'),
  'supplier front pack photo is optional'
);

select ok(
  (select is_nullable='YES' from information_schema.columns where table_schema='public' and table_name='product_catalog_submissions' and column_name='back_image_path'),
  'supplier back pack photo is optional'
);

select ok(
  not exists (
    select 1 from pg_constraint
    where conrelid='public.product_catalog_submissions'::regclass
      and contype='c'
      and pg_get_constraintdef(oid) ilike '%ownership_declaration_accepted%'
      and pg_get_constraintdef(oid) ilike '%true%'
  ),
  'database does not force supplier declaration acceptance'
);

select ok(
  (select is_nullable='YES' from information_schema.columns where table_schema='public' and table_name='product_catalog_submissions' and column_name='manufacturer_name'),
  'manufacturer name is optional for supplier submissions'
);

select ok(
  (select position('front_image_path IS NULL' in pg_get_expr(polwithcheck,polrelid))>0
    and position('back_image_path IS NULL' in pg_get_expr(polwithcheck,polrelid))>0
   from pg_policy where polname='product_catalog_submissions_insert_authorized_business'
     and polrelid='public.product_catalog_submissions'::regclass),
  'supplier insert policy accepts missing front and back photos'
);

select ok(
  position('ownership_declaration_accepted' in pg_get_expr(polwithcheck,polrelid))=0,
  'supplier insert policy does not require a declaration checkbox'
)
from pg_policy where polname='product_catalog_submissions_insert_authorized_business'
  and polrelid='public.product_catalog_submissions'::regclass;

select * from finish();
rollback;
