create or replace function private.get_lokli_supplier_group_buy_summary(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_supplier_org uuid; v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select supplier_organization_id into v_supplier_org from public.supplier_group_buy_campaigns where id=p_campaign_id;
  if v_supplier_org is null or not private.is_lokli_org_member(v_supplier_org,'supplier') then
    raise exception 'Supplier campaign access denied' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id',b.id,'retailer_organization_id',b.retailer_organization_id,
    'retailer_name',o.name,'booked_at',b.booked_at,'status',b.status,
    'items',(select coalesce(jsonb_agg(jsonb_build_object('sku_id',bi.sku_id,'product_name',p.title,'quantity',bi.quantity,'unit_price_paise',bi.unit_price_paise)), '[]'::jsonb)
      from public.supplier_group_buy_booking_items bi
      join public.product_skus s on s.id=bi.sku_id join public.products p on p.id=s.product_id
      where bi.booking_id=b.id)
  ) order by b.booked_at), '[]'::jsonb) into v_result
  from public.supplier_group_buy_bookings b
  join public.organizations o on o.id=b.retailer_organization_id
  where b.campaign_id=p_campaign_id;
  return v_result;
end;
$$;
drop function if exists public.get_lokli_supplier_group_buy_summary(uuid);
create or replace function public.get_lokli_supplier_group_buy_summary(uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.get_lokli_supplier_group_buy_summary($1);
$$;
revoke all on function private.get_lokli_supplier_group_buy_summary(uuid) from public,anon;
grant execute on function private.get_lokli_supplier_group_buy_summary(uuid) to authenticated;
revoke all on function public.get_lokli_supplier_group_buy_summary(uuid) from public,anon;
grant execute on function public.get_lokli_supplier_group_buy_summary(uuid) to authenticated;
