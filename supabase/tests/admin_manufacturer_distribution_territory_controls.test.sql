begin;
select plan(15);

select has_column('private','manufacturer_territories','district','Manufacturer territories support district-level configuration');
select has_column('private','manufacturer_territories','locality','Manufacturer territories support locality-level configuration');
select has_column('private','manufacturer_territories','distribution_model','Each territory stores its own distribution model');
select has_column('private','manufacturer_territories','dispatch_responsibility','Each territory stores dispatch responsibility');
select has_table('private','manufacturer_territory_distributor_assignments','Distributor assignments are stored separately with history');
select has_index('private','manufacturer_territory_distributor_assignments','manufacturer_territory_distributor_pair_active_uidx','A distributor cannot be actively assigned twice to the same territory');
select has_index('private','manufacturer_territory_distributor_assignments','manufacturer_territory_one_primary_distributor_uidx','A territory can have at most one active primary distributor');
select has_function('public','get_lokli_admin_manufacturer_distribution_config',array['uuid'],'Admin distribution configuration read RPC exists');
select has_function('public','manage_lokli_admin_manufacturer_distribution',array['uuid','text','jsonb'],'Admin distribution configuration mutation RPC exists');
select ok(not has_function_privilege('anon','public.get_lokli_admin_manufacturer_distribution_config(uuid)','EXECUTE')
 and has_function_privilege('authenticated','public.get_lokli_admin_manufacturer_distribution_config(uuid)','EXECUTE'),'Distribution read RPC is not anonymous');
select ok(not has_function_privilege('anon','public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb)','EXECUTE'),'Distribution mutation RPC is not anonymous');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb)'::regprocedure),'Distribution mutation RPC has hardened definer settings');
select ok(not has_table_privilege('authenticated','private.manufacturer_territory_distributor_assignments','SELECT'),'Distributor assignments have no direct authenticated table access');

select ok(position('manufacturer_distributor' in pg_get_functiondef('public.get_lokli_admin_manufacturer_distribution_config(uuid)'::regprocedure))>0,'Combined manufacturer-distributors can be selected as eligible distribution partners');
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb)'::regprocedure))>0,'Combined manufacturer-distributors can be assigned to another manufacturers territory');
select * from finish();
rollback;
