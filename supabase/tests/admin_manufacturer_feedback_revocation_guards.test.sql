begin;
select plan(7);
select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text)'::regprocedure))) > 0,
  'admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.admin_create_lokli_manufacturer_offer(uuid,text,text,text,numeric,bigint,timestamptz,timestamptz,boolean)'::regprocedure))) > 0,
  'admin_create_lokli_manufacturer_offer(uuid,text,text,text,numeric,bigint,timestamptz,timestamptz,boolean) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.admin_create_lokli_manufacturer_product(uuid,text,text,uuid,text,text,text,text,text,numeric,bigint,bigint,numeric,text,numeric)'::regprocedure))) > 0,
  'admin_create_lokli_manufacturer_product(uuid,text,text,uuid,text,text,text,text,text,numeric,bigint,bigint,numeric,text,numeric) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.admin_update_lokli_company_admin_feedback(uuid,text,text)'::regprocedure))) > 0,
  'admin_update_lokli_company_admin_feedback(uuid,text,text) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb)'::regprocedure))) > 0,
  'bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamptz,timestamptz,uuid,uuid,numeric,bigint,numeric)'::regprocedure))) > 0,
  'create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamptz,timestamptz,uuid,uuid,numeric,bigint,numeric) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb)'::regprocedure))) > 0,
  'manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb) rejects revoked Admin grants'
);
select * from finish();
rollback;
