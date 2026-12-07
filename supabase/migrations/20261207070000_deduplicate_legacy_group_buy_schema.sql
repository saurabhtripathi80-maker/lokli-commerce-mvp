-- Remove retired threshold-based Group Buying schema.
-- Both tables were verified empty and have no inbound foreign-key dependants.
drop table if exists public.group_buy_members;
drop table if exists public.group_buy_campaigns;

-- Remove a redundant uniqueness constraint: (organization_id,user_id) is already unique,
-- so adding the primary-key id to the same key adds no protection.
alter table public.organization_memberships
  drop constraint if exists organization_memberships_organization_id_user_id_id_key;

comment on table public.market_group_buy_campaigns is 'Current customer-facing mart Group Buying campaigns; multi-product/category buckets with per-customer caps and expiry closure.';
comment on table public.supplier_group_buy_campaigns is 'Current supplier-to-mart collective procurement campaigns.';
