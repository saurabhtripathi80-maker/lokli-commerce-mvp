begin;
select plan(4);

select ok(
  not has_table_privilege('authenticated','public.store_memberships','UPDATE'),
  'authenticated clients cannot directly update store memberships'
);

select ok(
  not has_column_privilege('authenticated','public.store_memberships','store_id','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','organization_id','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','user_id','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','role','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','status','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','created_by','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','id','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','created_at','UPDATE')
  and not has_column_privilege('authenticated','public.store_memberships','updated_at','UPDATE'),
  'authenticated clients have no residual column-level UPDATE privilege'
);

select ok(
  has_function_privilege('authenticated','public.accept_lokli_store_email_invitations()','EXECUTE'),
  'authenticated users retain the scoped store invitation acceptance RPC'
);

select ok(
  has_function_privilege('authenticated','public.manage_lokli_store_member(uuid,uuid,text,text)','EXECUTE'),
  'authenticated store managers retain the scoped store membership management RPC'
);

select * from finish();
rollback;
