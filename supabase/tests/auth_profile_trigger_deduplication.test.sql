begin;
select plan(3);

select ok(
  not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and not t.tgisinternal
      and t.tgname = 'on_auth_user_created'
  ),
  'legacy duplicate profile trigger is absent'
);

select ok(
  exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and not t.tgisinternal
      and t.tgname = 'on_auth_user_created_lokli'
  ),
  'canonical Lokli profile trigger remains installed'
);

select ok(
  position('raw_user_meta_data' in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0
  and position("'full_name'" in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0
  and position("'name'" in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0
  and position("'customer'" in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0,
  'canonical profile handler supports display-name fallbacks and safe customer default'
);

select * from finish();
rollback;
