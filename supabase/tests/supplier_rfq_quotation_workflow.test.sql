begin;
select plan(9);

select ok(
  (select count(*)=6 from pg_tables where schemaname='public' and tablename in (
    'supplier_rfq_requests','supplier_rfq_invites','supplier_rfq_items',
    'supplier_rfq_quotes','supplier_rfq_quote_items','supplier_rfq_events'
  )),
  'all RFQ and quotation workflow tables exist'
);

select ok(
  (select count(*)=6 from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in (
    'supplier_rfq_requests','supplier_rfq_invites','supplier_rfq_items',
    'supplier_rfq_quotes','supplier_rfq_quote_items','supplier_rfq_events'
   ) and c.relrowsecurity),
  'RLS is enabled on every RFQ workflow table'
);

select ok(
  (select count(*)=6 from pg_policies
   where schemaname='public' and tablename in (
    'supplier_rfq_requests','supplier_rfq_invites','supplier_rfq_items',
    'supplier_rfq_quotes','supplier_rfq_quote_items','supplier_rfq_events'
   )),
  'participant-scoped read policies exist for every RFQ table'
);

select ok(
  (select bool_and(has_table_privilege('authenticated',c.oid,'SELECT')
                    and not has_table_privilege('authenticated',c.oid,'INSERT')
                    and not has_table_privilege('authenticated',c.oid,'UPDATE'))
   from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in (
    'supplier_rfq_requests','supplier_rfq_invites','supplier_rfq_items',
    'supplier_rfq_quotes','supplier_rfq_quote_items','supplier_rfq_events'
   )),
  'authenticated clients can read through RLS but cannot write directly'
);

select ok(
  not has_function_privilege('anon','public.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb)','EXECUTE')
  and not has_function_privilege('anon','public.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb)','EXECUTE')
  and not has_function_privilege('anon','public.accept_lokli_supplier_rfq_quote(uuid,uuid,text)','EXECUTE')
  and has_function_privilege('authenticated','public.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb)','EXECUTE')
  and has_function_privilege('authenticated','public.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb)','EXECUTE')
  and has_function_privilege('authenticated','public.accept_lokli_supplier_rfq_quote(uuid,uuid,text)','EXECUTE'),
  'RFQ RPCs are authenticated-only'
);

select ok(
  (select count(*)=3 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname in (
    'create_lokli_supplier_rfq','submit_lokli_supplier_rfq_quote','accept_lokli_supplier_rfq_quote'
   ) and not p.prosecdef),
  'public RPC wrappers run as invokers'
);

select alike(
  pg_get_functiondef('private.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb)'::regprocedure),
  '%has_store_permission%',
  'RFQ creation verifies store purchasing permission'
);

select alike(
  pg_get_functiondef('private.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb)'::regprocedure),
  '%has_org_role%',
  'quotation submission verifies supplier organisation membership'
);

select alike(
  pg_get_functiondef('private.accept_lokli_supplier_rfq_quote(uuid,uuid,text)'::regprocedure),
  '%create_lokli_manual_purchase_order%',
  'accepted quote converts through the existing purchase-order workflow'
);

select * from finish();
rollback;
