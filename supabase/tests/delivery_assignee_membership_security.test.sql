begin;
select plan(9);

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

select ok(
  position('sm.status = ''active''' in (select with_check from pg_policies where schemaname='storage' and tablename='objects' and policyname='lokli_delivery_proof_upload_assigned')) > 0
  and position('sm.role <> ''viewer''' in (select with_check from pg_policies where schemaname='storage' and tablename='objects' and policyname='lokli_delivery_proof_upload_assigned')) > 0,
  'proof upload requires active non-viewer membership for assigned user'
);
select ok(
  position('sm.status = ''active''' in (select qual from pg_policies where schemaname='storage' and tablename='objects' and policyname='lokli_delivery_proof_read_scoped')) > 0
  and position('sm.role <> ''viewer''' in (select qual from pg_policies where schemaname='storage' and tablename='objects' and policyname='lokli_delivery_proof_read_scoped')) > 0,
  'proof read does not retain access for inactive assigned users'
);
select ok(
  position('sm.status = ''active''' in (select qual from pg_policies where schemaname='storage' and tablename='objects' and policyname='lokli_delivery_proof_delete_assigned')) > 0
  and position('sm.role <> ''viewer''' in (select qual from pg_policies where schemaname='storage' and tablename='objects' and policyname='lokli_delivery_proof_delete_assigned')) > 0,
  'proof deletion requires active non-viewer membership for assigned user'
);


select ok(
  position('sm.status=''active''' in pg_get_functiondef('public.get_lokli_order_delivery_batches(uuid)'::regprocedure)) > 0
  and position('sm.role <> ''viewer''' in pg_get_functiondef('public.get_lokli_order_delivery_batches(uuid)'::regprocedure)) > 0
  and position('om.status=''active''' in pg_get_functiondef('public.get_lokli_order_delivery_batches(uuid)'::regprocedure)) > 0,
  'delivery batch read requires current active non-viewer store and organization membership for the assigned user'
);
select ok(
  position('join public.organization_memberships om' in pg_get_functiondef('public.assign_lokli_order_delivery(uuid,uuid,text)'::regprocedure)) > 0
  and position('om.status=''active''' in pg_get_functiondef('public.assign_lokli_order_delivery(uuid,uuid,text)'::regprocedure)) > 0,
  'delivery assignment target must have active organization membership as well as active store membership'
);

select * from finish();
rollback;
