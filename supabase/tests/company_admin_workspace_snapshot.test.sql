begin;
select plan(19);

select ok(
  to_regprocedure('public.get_lokli_company_admin_workspace_snapshot()') is not null,
  'unified Company Admin workspace snapshot RPC exists'
);

select ok(
  has_function_privilege('authenticated', 'public.get_lokli_company_admin_workspace_snapshot()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_lokli_company_admin_workspace_snapshot()', 'EXECUTE'),
  'only authenticated browser sessions can request the Admin snapshot'
);

select ok(
  (select p.prosecdef from pg_proc p where p.oid = 'public.get_lokli_company_admin_workspace_snapshot()'::regprocedure),
  'snapshot executes with controlled definer privileges'
);

select ok(
  position('auth.uid()' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0
  and position('company_admin_grants' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0,
  'snapshot enforces the signed-in Company Admin grant'
);

select ok(
  position('retailer_supplier_relationships' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0
  and position('supplier_login_accounts' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0,
  'supplier overview reuses the retailer supplier relationship and existing login registry'
);


select ok(
  to_regclass('private.manufacturer_profiles') is not null
  and to_regclass('public.manufacturer_product_listings') is not null
  and to_regclass('private.manufacturer_offers') is not null
  and to_regclass('private.manufacturer_sample_requests') is not null,
  'manufacturer onboarding, listings, offers and sampling use dedicated tables'
);

select ok(
  (select relrowsecurity from pg_class where oid='public.manufacturer_product_listings'::regclass)
  and not has_table_privilege('anon','public.manufacturer_product_listings','SELECT')
  and not has_table_privilege('authenticated','public.manufacturer_product_listings','SELECT')
  and not has_table_privilege('authenticated','private.manufacturer_profiles','SELECT'),
  'manufacturer records are protected from direct browser table access'
);

select ok(
  has_function_privilege('authenticated','public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text)','EXECUTE'),
  'manufacturer onboarding is authenticated Admin-only'
);

select ok(
  position('platform.manage' in pg_get_functiondef('public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text)'::regprocedure)) > 0,
  'manufacturer onboarding enforces Company Admin management permissions'
);

select ok(
  has_function_privilege('authenticated','public.get_lokli_retailer_new_manufacturer_brands()','EXECUTE')
  and not has_function_privilege('anon','public.get_lokli_retailer_new_manufacturer_brands()','EXECUTE')
  and position('organization_memberships' in pg_get_functiondef('public.get_lokli_retailer_new_manufacturer_brands()'::regprocedure)) > 0,
  'manufacturer discovery requires an authenticated retailer membership'
);

select ok(
  has_function_privilege('anon','public.get_lokli_promoted_emerging_brands()','EXECUTE')
  and position('is_lokli_promoted' in pg_get_functiondef('public.get_lokli_promoted_emerging_brands()'::regprocedure)) > 0
  and position('is_emerging_brand' in pg_get_functiondef('public.get_lokli_promoted_emerging_brands()'::regprocedure)) > 0,
  'customer spotlight only exposes Lokli-promoted emerging brands'
);

select ok(
  to_regprocedure('public.retailer_request_manufacturer_sample(uuid,uuid,uuid,uuid,numeric,text)') is not null
  and to_regprocedure('public.retailer_request_manufacturer_sample(uuid,uuid,uuid,numeric,text)') is not null
  and not has_function_privilege('anon','public.retailer_request_manufacturer_sample(uuid,uuid,uuid,uuid,numeric,text)','EXECUTE')
  and position('has_store_permission' in pg_get_functiondef('public.retailer_request_manufacturer_sample(uuid,uuid,uuid,uuid,numeric,text)'::regprocedure)) > 0,
  'sample requests are authenticated and scoped to a retailer store permission'
);

select ok(
  to_regprocedure('public.retailer_request_manufacturer_sample(uuid,uuid,uuid,numeric,text)') is null,
  'ambiguous legacy sample-request signature is removed'
);

select ok(
  position('manufacturer_profiles' in pg_get_functiondef('public.get_lokli_retailer_suppliers(uuid)'::regprocedure)) > 0,
  'manufacturer brands are excluded from the standard distributor directory'
);


select ok(
  has_function_privilege('authenticated','public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid)','EXECUTE')
  and not has_function_privilege('anon','public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid)','EXECUTE')
  and position('has_store_permission' in pg_get_functiondef('public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid)'::regprocedure)) > 0,
  'retailer buying-list connection is authenticated and store-permission scoped'
);


select ok(
  has_function_privilege('authenticated','public.get_lokli_retailer_manufacturer_assortment_pricing(uuid)','EXECUTE')
  and not has_function_privilege('anon','public.get_lokli_retailer_manufacturer_assortment_pricing(uuid)','EXECUTE')
  and position('has_store_permission' in pg_get_functiondef('public.get_lokli_retailer_manufacturer_assortment_pricing(uuid)'::regprocedure)) > 0,
  'manufacturer wholesale prices are visible only to the authenticated retailer store workspace'
);


select ok(
  position('retailer_supplier_relationships' in pg_get_functiondef('public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid)'::regprocedure)) > 0
  and position('supplier_retailer_trade_terms' in pg_get_functiondef('public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid)'::regprocedure)) > 0,
  'adding a manufacturer SKU creates the retailer relationship and proposes the recorded commercial terms'
);

select ok(
  exists(select 1 from pg_constraint where conrelid='private.manufacturer_profiles'::regclass and conname='manufacturer_profiles_credit_days_check' and pg_get_constraintdef(oid) like '%90%'),
  'manufacturer credit terms stay within the existing 90-day supplier trade-term limit'
);


select ok(
  position('left join public.manufacturer_product_listings' in pg_get_functiondef('public.get_lokli_promoted_emerging_brands()'::regprocedure)) > 0,
  'customer promoted brand spotlight includes an onboarded brand before its first product is listed'
);

select * from finish();
rollback;
