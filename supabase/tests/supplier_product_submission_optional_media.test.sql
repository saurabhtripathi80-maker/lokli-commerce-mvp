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
  (select column_default='false' and is_nullable='NO' from information_schema.columns where table_schema='public' and table_name='product_catalog_submissions' and column_name='ownership_declaration_accepted'),
  'supporting declaration is not required to create a supplier product submission'
);

select * from finish();
rollback;
