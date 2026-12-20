begin;
select plan(3);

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

select * from finish();
rollback;
