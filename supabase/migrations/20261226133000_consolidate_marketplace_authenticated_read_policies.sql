-- Consolidate authenticated SELECT policies without changing public marketplace visibility.
-- The public branches remain available to anon + authenticated. Additional private
-- branches are explicitly gated by auth.uid() so anon access is unchanged.

begin;

drop policy if exists market_group_buy_campaign_public_read on public.market_group_buy_campaigns;
drop policy if exists market_group_buy_campaign_read on public.market_group_buy_campaigns;
create policy market_group_buy_campaign_read
on public.market_group_buy_campaigns
for select
to anon, authenticated
using (
  (
    status = 'active'
    and starts_at <= now()
    and ends_at > now()
  )
  or (
    auth.uid() is not null
    and (
      (
        status = any (array['active'::text, 'scheduled'::text])
        and starts_at <= now()
        and ends_at > now()
      )
      or (
        status = any (array['completed'::text, 'cancelled'::text])
        and private.can_read_lokli_market_group_buy_campaign(id)
      )
      or private.has_store_permission(store_id, 'offers.manage'::text)
    )
  )
);

drop policy if exists market_group_buy_item_public_read on public.market_group_buy_items;
drop policy if exists market_group_buy_item_read on public.market_group_buy_items;
create policy market_group_buy_item_read
on public.market_group_buy_items
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.market_group_buy_campaigns c
    where c.id = market_group_buy_items.campaign_id
      and c.status = 'active'
      and c.starts_at <= now()
      and c.ends_at > now()
  )
  or (
    auth.uid() is not null
    and exists (
      select 1
      from public.market_group_buy_campaigns c
      where c.id = market_group_buy_items.campaign_id
        and (
          (
            c.status = any (array['active'::text, 'scheduled'::text, 'completed'::text])
            and c.starts_at <= now()
            and c.ends_at > now()
          )
          or private.has_store_permission(c.store_id, 'offers.manage'::text)
        )
    )
  )
);

drop policy if exists products_public_active_select on public.products;
drop policy if exists products_store_custom_select on public.products;
create policy products_public_active_select
on public.products
for select
to anon, authenticated
using (
  (
    status = 'active'
    and (owner_store_id is null or private.is_store_product_published(id))
  )
  or (
    auth.uid() is not null
    and status = 'active'
    and owner_store_id is not null
    and private.has_store_permission(owner_store_id, 'inventory.read'::text)
  )
);

drop policy if exists product_skus_public_active_select on public.product_skus;
drop policy if exists product_skus_store_custom_select on public.product_skus;
create policy product_skus_public_active_select
on public.product_skus
for select
to anon, authenticated
using (
  (
    status = 'active'
    and exists (
      select 1
      from public.products p
      where p.id = product_skus.product_id
        and p.status = 'active'
        and (p.owner_store_id is null or private.is_store_product_published(p.id))
    )
  )
  or (
    auth.uid() is not null
    and status = 'active'
    and exists (
      select 1
      from public.products p
      where p.id = product_skus.product_id
        and p.status = 'active'
        and p.owner_store_id is not null
        and private.has_store_permission(p.owner_store_id, 'inventory.read'::text)
    )
  )
);

commit;
