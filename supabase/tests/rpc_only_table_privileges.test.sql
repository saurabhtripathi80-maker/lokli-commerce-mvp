-- RPC-only ledger tables must not become directly accessible through the Data API.
-- Their SECURITY DEFINER/server workflows perform the scoped authorization.
begin;
select plan(70);

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='inventory_batch_consumptions' and c.relkind='r'), 'inventory_batch_consumptions: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='inventory_batch_consumptions'), 'inventory_batch_consumptions: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.inventory_batch_consumptions', 'SELECT'), 'inventory_batch_consumptions: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.inventory_batch_consumptions', 'INSERT'), 'inventory_batch_consumptions: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.inventory_batch_consumptions', 'UPDATE'), 'inventory_batch_consumptions: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.inventory_batch_consumptions', 'DELETE'), 'inventory_batch_consumptions: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.inventory_batch_consumptions', 'SELECT'), 'inventory_batch_consumptions: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.inventory_batch_consumptions', 'INSERT'), 'inventory_batch_consumptions: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.inventory_batch_consumptions', 'UPDATE'), 'inventory_batch_consumptions: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.inventory_batch_consumptions', 'DELETE'), 'inventory_batch_consumptions: authenticated has no direct DELETE privilege');

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='organization_invitations' and c.relkind='r'), 'organization_invitations: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='organization_invitations'), 'organization_invitations: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.organization_invitations', 'SELECT'), 'organization_invitations: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.organization_invitations', 'INSERT'), 'organization_invitations: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.organization_invitations', 'UPDATE'), 'organization_invitations: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.organization_invitations', 'DELETE'), 'organization_invitations: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.organization_invitations', 'SELECT'), 'organization_invitations: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.organization_invitations', 'INSERT'), 'organization_invitations: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.organization_invitations', 'UPDATE'), 'organization_invitations: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.organization_invitations', 'DELETE'), 'organization_invitations: authenticated has no direct DELETE privilege');

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='payment_gateway_webhook_events' and c.relkind='r'), 'payment_gateway_webhook_events: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='payment_gateway_webhook_events'), 'payment_gateway_webhook_events: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.payment_gateway_webhook_events', 'SELECT'), 'payment_gateway_webhook_events: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.payment_gateway_webhook_events', 'INSERT'), 'payment_gateway_webhook_events: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.payment_gateway_webhook_events', 'UPDATE'), 'payment_gateway_webhook_events: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.payment_gateway_webhook_events', 'DELETE'), 'payment_gateway_webhook_events: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.payment_gateway_webhook_events', 'SELECT'), 'payment_gateway_webhook_events: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.payment_gateway_webhook_events', 'INSERT'), 'payment_gateway_webhook_events: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.payment_gateway_webhook_events', 'UPDATE'), 'payment_gateway_webhook_events: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.payment_gateway_webhook_events', 'DELETE'), 'payment_gateway_webhook_events: authenticated has no direct DELETE privilege');

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='store_order_delivery_batch_items' and c.relkind='r'), 'store_order_delivery_batch_items: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='store_order_delivery_batch_items'), 'store_order_delivery_batch_items: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_items', 'SELECT'), 'store_order_delivery_batch_items: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_items', 'INSERT'), 'store_order_delivery_batch_items: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_items', 'UPDATE'), 'store_order_delivery_batch_items: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_items', 'DELETE'), 'store_order_delivery_batch_items: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_items', 'SELECT'), 'store_order_delivery_batch_items: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_items', 'INSERT'), 'store_order_delivery_batch_items: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_items', 'UPDATE'), 'store_order_delivery_batch_items: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_items', 'DELETE'), 'store_order_delivery_batch_items: authenticated has no direct DELETE privilege');

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='store_order_delivery_batch_verifications' and c.relkind='r'), 'store_order_delivery_batch_verifications: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='store_order_delivery_batch_verifications'), 'store_order_delivery_batch_verifications: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_verifications', 'SELECT'), 'store_order_delivery_batch_verifications: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_verifications', 'INSERT'), 'store_order_delivery_batch_verifications: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_verifications', 'UPDATE'), 'store_order_delivery_batch_verifications: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batch_verifications', 'DELETE'), 'store_order_delivery_batch_verifications: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_verifications', 'SELECT'), 'store_order_delivery_batch_verifications: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_verifications', 'INSERT'), 'store_order_delivery_batch_verifications: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_verifications', 'UPDATE'), 'store_order_delivery_batch_verifications: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batch_verifications', 'DELETE'), 'store_order_delivery_batch_verifications: authenticated has no direct DELETE privilege');

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='store_order_delivery_batches' and c.relkind='r'), 'store_order_delivery_batches: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='store_order_delivery_batches'), 'store_order_delivery_batches: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batches', 'SELECT'), 'store_order_delivery_batches: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batches', 'INSERT'), 'store_order_delivery_batches: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batches', 'UPDATE'), 'store_order_delivery_batches: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_batches', 'DELETE'), 'store_order_delivery_batches: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batches', 'SELECT'), 'store_order_delivery_batches: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batches', 'INSERT'), 'store_order_delivery_batches: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batches', 'UPDATE'), 'store_order_delivery_batches: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_batches', 'DELETE'), 'store_order_delivery_batches: authenticated has no direct DELETE privilege');

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='store_order_delivery_verifications' and c.relkind='r'), 'store_order_delivery_verifications: row level security remains enabled');
select ok(not exists (select 1 from pg_policies where schemaname='public' and tablename='store_order_delivery_verifications'), 'store_order_delivery_verifications: no direct table policies are exposed');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_verifications', 'SELECT'), 'store_order_delivery_verifications: anon has no direct SELECT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_verifications', 'INSERT'), 'store_order_delivery_verifications: anon has no direct INSERT privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_verifications', 'UPDATE'), 'store_order_delivery_verifications: anon has no direct UPDATE privilege');
select ok(not has_table_privilege('anon', 'public.store_order_delivery_verifications', 'DELETE'), 'store_order_delivery_verifications: anon has no direct DELETE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_verifications', 'SELECT'), 'store_order_delivery_verifications: authenticated has no direct SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_verifications', 'INSERT'), 'store_order_delivery_verifications: authenticated has no direct INSERT privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_verifications', 'UPDATE'), 'store_order_delivery_verifications: authenticated has no direct UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.store_order_delivery_verifications', 'DELETE'), 'store_order_delivery_verifications: authenticated has no direct DELETE privilege');

select * from finish();
rollback;
