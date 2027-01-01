-- Governed platform-control registry with two-person approval.
begin;
select plan(11);
select ok(to_regclass('private.company_admin_platform_controls') is not null,'platform control registry exists');
select ok(to_regclass('private.company_admin_platform_control_requests') is not null,'platform control approval queue exists');
select ok((select count(*)=4 from private.company_admin_platform_controls),'four initial platform controls are registered');
select ok((select bool_and(is_enabled) from private.company_admin_platform_controls),'all initial controls preserve enabled platform behaviour');
select ok(not has_table_privilege('anon','private.company_admin_platform_controls','SELECT') and not has_table_privilege('authenticated','private.company_admin_platform_controls','SELECT'),'browser roles cannot read private control tables directly');
select ok(has_function_privilege('authenticated','public.list_lokli_company_admin_platform_controls()','EXECUTE') and not has_function_privilege('anon','public.list_lokli_company_admin_platform_controls()','EXECUTE'),'control listing is authenticated only');
select ok(has_function_privilege('authenticated','public.request_lokli_company_admin_platform_control(text,boolean,text)','EXECUTE') and not has_function_privilege('anon','public.request_lokli_company_admin_platform_control(text,boolean,text)','EXECUTE'),'control requests are authenticated only');
select ok(has_function_privilege('authenticated','public.review_lokli_company_admin_platform_control(uuid,boolean,text)','EXECUTE') and not has_function_privilege('anon','public.review_lokli_company_admin_platform_control(uuid,boolean,text)','EXECUTE'),'approval is authenticated only');
select ok(position('v_req.requested_by = v_actor' in regexp_replace(pg_get_functiondef('public.review_lokli_company_admin_platform_control(uuid,boolean,text)'::regprocedure), E'\\s+', ' ', 'g'))>0,'requester cannot approve their own change');
select ok(position('platform_control.approved_deferred' in pg_get_functiondef('public.review_lokli_company_admin_platform_control(uuid,boolean,text)'::regprocedure))>0 and position('update private.company_admin_platform_controls' in pg_get_functiondef('public.review_lokli_company_admin_platform_control(uuid,boolean,text)'::regprocedure))=0 and position('company_admin_audit_events' in pg_get_functiondef('public.review_lokli_company_admin_platform_control(uuid,boolean,text)'::regprocedure))>0,'approved launch policies are deferred, never applied in development, and audit logged');
select ok(
  exists (
    select 1
    from pg_index i
    join pg_class idx on idx.oid = i.indexrelid
    join pg_namespace n on n.oid = idx.relnamespace
    where n.nspname = 'private'
      and idx.relname = 'company_admin_control_requests_one_pending_per_control_idx'
      and i.indisunique
      and pg_get_expr(i.indpred, i.indrelid) like '%pending%'
  ),
  'database enforces at most one pending request per control'
);
select * from finish();
rollback;
