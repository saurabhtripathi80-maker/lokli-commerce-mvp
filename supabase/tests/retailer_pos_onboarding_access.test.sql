begin;
select plan(6);

select has_function(
  'public',
  'create_lokli_pos_sale',
  array['uuid','uuid','jsonb','jsonb','text','uuid','date'],
  'Retailer POS sale RPC exists'
);

select ok(
  position(
    $assert$s.statusin('active','draft')$assert$
    in lower(regexp_replace(
      pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure),
      '[[:space:]]',
      '',
      'g'
    ))
  ) > 0,
  'POS sale supports draft stores during retailer setup'
);

select ok(
  position(
    $assert$o.statusin('active','pending')$assert$
    in lower(regexp_replace(
      pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure),
      '[[:space:]]',
      '',
      'g'
    ))
  ) > 0,
  'POS sale supports pending retailer organisations during setup'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)',
    'EXECUTE'
  ),
  'Authenticated retailer staff can call the permission-guarded POS RPC'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)',
    'EXECUTE'
  ),
  'Anonymous users cannot call the retailer POS RPC'
);

select ok(
  position(
    $$khata.manage$$
    in pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure)
  ) > 0
  and position(
    $$Khata permission required to create a credit bill$$
    in pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure)
  ) > 0,
  'POS credit billing requires the store Khata permission'
);

select * from finish();
rollback;
