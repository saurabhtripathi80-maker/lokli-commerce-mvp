begin;
select plan(5);
select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.get_lokli_company_admin_product_catalogue(text,text,text,integer,integer)'::regprocedure))) > 0,
  'get_lokli_company_admin_product_catalogue(text,text,text,integer,integer) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.get_lokli_company_admin_store_directory(text,text,text,integer,integer)'::regprocedure))) > 0,
  'get_lokli_company_admin_store_directory(text,text,text,integer,integer) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure))) > 0,
  'get_lokli_company_admin_workspace_snapshot() rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.list_lokli_company_admin_feedback(integer)'::regprocedure))) > 0,
  'list_lokli_company_admin_feedback(integer) rejects revoked Admin grants'
);

select ok(
  position('g.revoked_at is null' in lower(pg_get_functiondef('public.list_lokli_company_admin_manufacturers(integer)'::regprocedure))) > 0,
  'list_lokli_company_admin_manufacturers(integer) rejects revoked Admin grants'
);
select * from finish();
rollback;
