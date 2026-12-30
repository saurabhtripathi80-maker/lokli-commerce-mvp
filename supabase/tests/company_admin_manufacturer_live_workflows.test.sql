begin;
select plan(34);

select has_table('private','manufacturer_compliance_documents','Manufacturer compliance documents table exists');
select has_table('private','manufacturer_price_lists','Manufacturer price lists exist');
select has_table('private','manufacturer_price_list_items','Retailer and volume pricing tiers exist');
select has_table('private','manufacturer_warehouses','Manufacturer warehouses exist');
select has_table('private','manufacturer_territories','Manufacturer delivery territories exist');
select has_table('private','manufacturer_quality_checks','Manufacturer quality checks exist');
select has_table('private','manufacturer_return_claims','Manufacturer returns and shortage claims exist');
select has_table('private','manufacturer_return_claim_items','Manufacturer return claim line items exist');
select has_table('private','manufacturer_product_recalls','Product recall records exist');
select has_table('private','manufacturer_product_recall_items','Product recall SKU and batch links exist');
select has_table('private','manufacturer_catalog_imports','Catalogue import audit records exist');

select has_function('public','manage_lokli_company_admin_manufacturer_workspace',array['uuid','text','jsonb'],'Manufacturer workspace action RPC exists');
select has_function('public','get_lokli_company_admin_manufacturer_workspace',array['uuid'],'Manufacturer workspace read RPC exists');
select has_function('public','create_lokli_company_admin_manufacturer_price_list',array['uuid','text','timestamp with time zone','timestamp with time zone','uuid','uuid','numeric','bigint','numeric'],'Retailer-specific price list RPC exists');

select ok(not has_function_privilege('anon','public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb)','EXECUTE'),'Workspace actions are authenticated-only');
select ok(not has_function_privilege('anon','public.get_lokli_company_admin_manufacturer_workspace(uuid)','EXECUTE')
 and has_function_privilege('authenticated','public.get_lokli_company_admin_manufacturer_workspace(uuid)','EXECUTE'),'Workspace read is authenticated-only');
select ok(not has_function_privilege('anon','public.create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamp with time zone,timestamp with time zone,uuid,uuid,numeric,bigint,numeric)','EXECUTE')
 and has_function_privilege('authenticated','public.create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamp with time zone,timestamp with time zone,uuid,uuid,numeric,bigint,numeric)','EXECUTE'),'Price list writes are authenticated-only');

select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb)'::regprocedure),'Workspace action RPC uses hardened definer execution');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure),'Workspace read RPC uses hardened definer execution');

select ok(exists(select 1 from storage.buckets where id='manufacturer-compliance-documents' and public=false),'Compliance documents use a private storage bucket');
select ok(exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='manufacturer_compliance_admin_upload'),'Compliance uploads require Admin policy');
select ok(exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='manufacturer_compliance_admin_read'),'Compliance reads require Admin policy');

select ok(position('inventory_batches' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure))>0,'Retailer GRN batch and expiry data is surfaced');
select ok(position('age_31_60_paise' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure))>0,'Credit ageing buckets are calculated');
select ok(position('quantity_dispatched' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure))>0,'Fill rate is based on dispatched quantities');
select ok(position('platform.manage' in pg_get_functiondef('public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb)'::regprocedure))>0,'Workspace writes require platform management permission');
select ok(position('platform.read' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure))>0,'Workspace reads require platform read permission');

select has_function('public','bulk_import_lokli_company_admin_manufacturer_catalogue',array['uuid','text','jsonb'],'Bulk catalogue import supports new and existing SKUs');
select ok(not has_function_privilege('anon','public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb)','EXECUTE'),'Bulk catalogue import is authenticated-only');
select ok(position('admin_create_lokli_manufacturer_product' in pg_get_functiondef('public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb)'::regprocedure))>0,'Bulk catalogue import creates new live product and SKU records through existing validation');
select ok(exists(select 1 from pg_trigger where tgname='manufacturer_recall_pause_listing' and not tgisinternal),'Issued recalls pause affected manufacturer catalogue listings');
select ok(exists(select 1 from pg_trigger where tgname='manufacturer_failed_qc_pause_listing' and not tgisinternal),'Failed quality checks pause affected manufacturer SKU listings');
select ok(exists(select 1 from pg_trigger where tgname='manufacturer_return_claim_item_owner_guard' and not tgisinternal),'Return claim line items are manufacturer and PO scoped');
select ok(exists(select 1 from pg_trigger where tgname='manufacturer_return_claim_amount_guard' and not tgisinternal),'Approved claim amount cannot exceed requested amount');
select * from finish();
rollback;
