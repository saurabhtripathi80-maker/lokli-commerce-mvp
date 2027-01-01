begin;
select plan(5);

select has_function(
  'public',
  'admin_attach_lokli_manufacturer_login',
  array['uuid','uuid','text'],
  'Manufacturer login attachment RPC exists'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)',
    'EXECUTE'
  )
  and has_function_privilege(
    'authenticated',
    'public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)',
    'EXECUTE'
  ),
  'Manufacturer login attachment is authenticated-only'
);

select ok(
  position(
    'g.revoked_at is null'
    in lower(pg_get_functiondef(
      'public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure
    ))
  ) > 0,
  'Manufacturer login attachment rejects revoked Super Admin grants'
);

select ok(
  position(
    'g.staff_role=''super_admin'''
    in regexp_replace(
      lower(pg_get_functiondef(
        'public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure
      )),
      '[[:space:]]+',
      '',
      'g'
    )
  ) > 0,
  'Manufacturer login attachment remains restricted to Company Super Admin'
);

select ok(
  (select prosecdef and proconfig @> array['search_path=""']::text[]
   from pg_proc
   where oid='public.admin_attach_lokli_manufacturer_login(uuid,uuid,text)'::regprocedure),
  'Manufacturer login attachment retains a hardened empty search path'
);

select * from finish();
rollback;
