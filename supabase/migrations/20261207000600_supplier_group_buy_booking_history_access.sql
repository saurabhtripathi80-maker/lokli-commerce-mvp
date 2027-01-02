create or replace function private.can_read_lokli_supplier_group_buy_campaign(p_campaign_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_supplier_org uuid; v_starts timestamptz; v_ends timestamptz; v_status text;
begin
  if auth.uid() is null then return false; end if;
  select supplier_organization_id,starts_at,ends_at,status
    into v_supplier_org,v_starts,v_ends,v_status
  from public.supplier_group_buy_campaigns where id=p_campaign_id;
  if not found then return false; end if;
  if private.is_lokli_org_member(v_supplier_org,'supplier') then return true; end if;
  if v_status in ('active','scheduled') and v_starts<=now() and v_ends>now() then return true; end if;
  return exists(
    select 1 from public.supplier_group_buy_bookings b
    where b.campaign_id=p_campaign_id
      and private.is_lokli_org_member(b.retailer_organization_id,'retailer')
  );
end;
$$;
revoke all on function private.can_read_lokli_supplier_group_buy_campaign(uuid) from public,anon;
grant execute on function private.can_read_lokli_supplier_group_buy_campaign(uuid) to authenticated;

drop policy if exists supplier_group_buy_campaign_read on public.supplier_group_buy_campaigns;
create policy supplier_group_buy_campaign_read on public.supplier_group_buy_campaigns
for select to authenticated using (private.can_read_lokli_supplier_group_buy_campaign(id));

drop policy if exists supplier_group_buy_item_read on public.supplier_group_buy_items;
create policy supplier_group_buy_item_read on public.supplier_group_buy_items
for select to authenticated using (private.can_read_lokli_supplier_group_buy_campaign(campaign_id));
