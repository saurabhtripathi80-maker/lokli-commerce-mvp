begin;
select plan(8);

select ok(
  position('o.organization_type=''retailer''' in pg_get_functiondef('public.list_lokli_store_team_members(uuid)'::regprocedure)) > 0,
  'team roster requires a retailer organization'
);
select ok(
  position('o.status <> ''suspended''' in pg_get_functiondef('public.list_lokli_store_team_members(uuid)'::regprocedure)) > 0
  and position('s.status <> ''suspended''' in pg_get_functiondef('public.list_lokli_store_team_members(uuid)'::regprocedure)) > 0,
  'team roster rejects suspended organizations and stores'
);
select ok(
  position('sm.organization_id=v_org_id' in pg_get_functiondef('public.list_lokli_store_team_members(uuid)'::regprocedure)) > 0,
  'team roster is bound to the selected store organization'
);

select ok(
  position('o.organization_type=''retailer''' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0,
  'team membership changes require a retailer organization'
);
select ok(
  position('o.status <> ''suspended''' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0
  and position('s.status <> ''suspended''' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0,
  'team membership changes reject suspended organizations and stores'
);
select ok(
  position('om.status=''active''' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0
  and position('sm.organization_id=v_org_id' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0,
  'actor and target memberships are bound to the active store organization'
);
select ok(
  position('v_target_role=''owner''' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0
  and position('v_owner_count<=1' in pg_get_functiondef('public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure)) > 0,
  'last active store owner protection is preserved'
);
select ok(
  (select coalesce(proconfig,'{}'::text[]) @> array['search_path=""']::text[]
   from pg_proc where oid='public.manage_lokli_store_member(uuid,uuid,text,text)'::regprocedure),
  'membership management function pins an empty search_path'
);

select * from finish();
rollback;
