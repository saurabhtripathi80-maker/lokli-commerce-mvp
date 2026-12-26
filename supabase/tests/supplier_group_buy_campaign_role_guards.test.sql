begin;
select plan(6);

select ok(
 position('private.has_org_role(p_supplier_organization_id' in lower(pg_get_functiondef('private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)'::regprocedure)))>0,
 'Supplier campaign creation requires supplier owner or admin'
);

select ok(
 position('private.has_org_role(v_campaign.supplier_organization_id' in lower(pg_get_functiondef('public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)'::regprocedure)))>0,
 'Supplier campaign updates require supplier owner or admin'
);

select ok(
 (select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)'::regprocedure),
 'Private campaign creation remains a hardened definer function'
);

select ok(
 (select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)'::regprocedure),
 'Campaign update remains a hardened definer function'
);

select ok(
 not has_function_privilege('anon','public.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)','EXECUTE'),
 'Campaign creation wrapper is authenticated-only'
);

select ok(
 not has_function_privilege('anon','public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)','EXECUTE'),
 'Campaign update is authenticated-only'
);

select * from finish();
rollback;
