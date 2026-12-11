begin;
select plan(4);

select ok(
  position('sm.status = ''active''' in pg_get_functiondef('public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text)'::regprocedure)) > 0,
  'batch completion requires active store membership for the assigned user'
);
select ok(
  position('sm.role <> ''viewer''' in pg_get_functiondef('public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text)'::regprocedure)) > 0,
  'batch completion does not permit viewer-role assignees'
);
select ok(
  position('sm.status=''active''' in pg_get_functiondef('public.complete_lokli_delivery_verified(uuid,text,text,text,text)'::regprocedure)) > 0,
  'legacy order completion requires active store membership for the assigned user'
);
select ok(
  position('sm.role<>''viewer''' in pg_get_functiondef('public.complete_lokli_delivery_verified(uuid,text,text,text,text)'::regprocedure)) > 0,
  'legacy order completion does not permit viewer-role assignees'
);

select * from finish();
rollback;
