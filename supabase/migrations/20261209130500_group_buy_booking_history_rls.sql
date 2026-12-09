-- Let a customer read the completed/cancelled campaign metadata for their own booking.
-- The helper runs with a fixed search_path and returns only an ownership boolean.

create or replace function private.can_read_lokli_market_group_buy_campaign(p_campaign_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.market_group_buy_bookings b
      where b.campaign_id = p_campaign_id
        and b.customer_id = (select auth.uid())
    );
$function$;

revoke all on function private.can_read_lokli_market_group_buy_campaign(uuid) from public, anon;
grant execute on function private.can_read_lokli_market_group_buy_campaign(uuid) to authenticated;

drop policy if exists market_group_buy_campaign_read on public.market_group_buy_campaigns;
create policy market_group_buy_campaign_read
on public.market_group_buy_campaigns
for select
to authenticated
using (
  (
    status in ('active','scheduled')
    and starts_at <= now()
    and ends_at > now()
  )
  or
  (
    status in ('completed','cancelled')
    and private.can_read_lokli_market_group_buy_campaign(id)
  )
  or private.has_store_permission(store_id,'offers.manage')
);
