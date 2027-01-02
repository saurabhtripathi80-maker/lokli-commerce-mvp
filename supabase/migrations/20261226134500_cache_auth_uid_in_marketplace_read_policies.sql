-- Evaluate auth.uid() once per statement rather than once per candidate row.
begin;
alter policy market_group_buy_campaign_read on public.market_group_buy_campaigns using (
(status='active' and starts_at<=now() and ends_at>now())
or ((select auth.uid()) is not null and (
(status=any(array['active'::text,'scheduled'::text]) and starts_at<=now() and ends_at>now())
or (status=any(array['completed'::text,'cancelled'::text]) and private.can_read_lokli_market_group_buy_campaign(id))
or private.has_store_permission(store_id,'offers.manage'::text))));
alter policy market_group_buy_item_read on public.market_group_buy_items using (
exists(select 1 from public.market_group_buy_campaigns c where c.id=market_group_buy_items.campaign_id and c.status='active' and c.starts_at<=now() and c.ends_at>now())
or ((select auth.uid()) is not null and exists(select 1 from public.market_group_buy_campaigns c where c.id=market_group_buy_items.campaign_id and (
(c.status=any(array['active'::text,'scheduled'::text,'completed'::text]) and c.starts_at<=now() and c.ends_at>now())
or private.has_store_permission(c.store_id,'offers.manage'::text)))));
alter policy products_public_active_select on public.products using (
(status='active' and (owner_store_id is null or private.is_store_product_published(id)))
or ((select auth.uid()) is not null and status='active' and owner_store_id is not null and private.has_store_permission(owner_store_id,'inventory.read'::text)));
alter policy product_skus_public_active_select on public.product_skus using (
(status='active' and exists(select 1 from public.products p where p.id=product_skus.product_id and p.status='active' and (p.owner_store_id is null or private.is_store_product_published(p.id))))
or ((select auth.uid()) is not null and status='active' and exists(select 1 from public.products p where p.id=product_skus.product_id and p.status='active' and p.owner_store_id is not null and private.has_store_permission(p.owner_store_id,'inventory.read'::text))));
commit;