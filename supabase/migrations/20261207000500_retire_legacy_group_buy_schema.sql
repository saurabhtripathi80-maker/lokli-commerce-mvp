-- The original threshold/minimum-participant Group Buying schema is now retired.
-- Keep the historical rows for audit, but remove all API access and obsolete RPCs.
revoke all privileges on table public.group_buy_campaigns, public.group_buy_members from public, anon, authenticated;
drop function if exists public.join_lokli_group_buy(uuid,integer);
drop function if exists private.join_lokli_group_buy(uuid,integer);
comment on table public.group_buy_campaigns is 'LEGACY ARCHIVE: threshold-based single-SKU group buying retired 2026-12-07. Historical rows retained; no client access.';
comment on table public.group_buy_members is 'LEGACY ARCHIVE: threshold-based group-buy memberships retired 2026-12-07. Historical rows retained; no client access.';
