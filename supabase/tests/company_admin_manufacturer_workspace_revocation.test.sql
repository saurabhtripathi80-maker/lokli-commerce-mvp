begin;
select plan(5);

select has_function(
  'public',
  'get_lokli_company_admin_manufacturer_workspace',
  array['uuid'],
  'Manufacturer Admin workspace read RPC exists'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.get_lokli_company_admin_manufacturer_workspace(uuid)',
    'EXECUTE'
  )
  and has_function_privilege(
    'authenticated',
    'public.get_lokli_company_admin_manufacturer_workspace(uuid)',
    'EXECUTE'
  ),
  'Manufacturer Admin workspace is authenticated-only'
);

select ok(
  position(
    'g.revoked_at is null'
    in lower(pg_get_functiondef(
      'public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure
    ))
  ) > 0,
  'Manufacturer Admin workspace rejects revoked grants even if grant status is inconsistent'
);

select ok(
  position(
    'platform.read'
    in pg_get_functiondef(
      'public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure
    )
  ) > 0,
  'Manufacturer Admin workspace still requires platform read permission'
);

select ok(
  (select prosecdef and proconfig @> array['search_path=""']::text[]
   from pg_proc
   where oid='public.get_lokli_company_admin_manufacturer_workspace(uuid)'::regprocedure),
  'Manufacturer Admin workspace retains a hardened empty search path'
);

select * from finish();
rollback;
